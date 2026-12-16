import { AiCallFailure, type AiCredential, type AiProvider } from "@app/ai-core";
import { assertValidTranslationRequest } from "../application/translation-request.ts";
import { TranslationFailure } from "../application/translation-failure.ts";
import type { TranslateOptions, TranslationRequest, TranslationResult, Translator } from "../application/translator.port.ts";
import { mergeGlossary } from "../domain/glossary.ts";
import { hasTranslatableText, protect, restore } from "../domain/protected-spans.ts";
import { batchTerms, planBatches, type BatchItem } from "./claude-cli/chunking.ts";
import {
  buildTranslationStdin,
  TRANSLATION_OUTPUT_JSON_SCHEMA,
  TranslationOutputSchema,
  translationSystemPrompt,
} from "./claude-cli/translation-prompt.ts";

// Phần trung tính với provider của việc dịch qua AI core (070, D-1): che, bỏ đoạn rỗng, chia lô, prompt, gọi tuần tự,
// kiểm tra chặt output, ánh xạ lỗi. Prompt và chia lô vẫn nằm ở `claude-cli/` vì lịch sử; chúng không phụ thuộc CLI.

type MappedReason = "timeout" | "process_failed" | "bad_output";

/** Message của các lỗi dịch. Không bao giờ chứa nội dung issue. */
export type AiTranslationMessages = Readonly<Record<MappedReason | "input_too_large" | "output_too_large", string>>;

/** Message trung tính của `AiTranslator` (provider bất kỳ). `ClaudeCliTranslator` giữ message "Claude CLI …" của nó. */
export const AI_TRANSLATION_MESSAGES: AiTranslationMessages = {
  timeout: "Lần gọi model quá thời gian cho phép",
  process_failed: "Lần gọi model thất bại",
  bad_output: "Model trả kết quả không hợp lệ",
  input_too_large: "Nội dung vượt giới hạn độ dài gửi tới model",
  output_too_large: "Bản dịch vượt giới hạn output token của model",
};

/**
 * `AiCallFailureReason` → lý do `TranslationFailure` (tập lý do dịch không đổi). Các lý do của provider gọi gateway (069)
 * gộp vào `process_failed` và giữ lý do AI ở `detail` (070, cộng thêm) để báo cáo và log thấy mã thật.
 */
const TRANSLATION_REASON = {
  timeout: "timeout",
  bad_output: "bad_output",
  process_failed: "process_failed",
  credential_unsupported: "process_failed",
  key_rejected: "process_failed",
  access_denied: "process_failed",
  rate_limited: "process_failed",
  unreachable: "process_failed",
} as const satisfies Record<Exclude<AiCallFailure["reason"], "aborted">, MappedReason>;

/** Lý do AI được giữ ở `detail` (lý do gộp vào `process_failed`). */
const DETAIL_REASONS: ReadonlySet<AiCallFailure["reason"]> = new Set([
  "credential_unsupported",
  "key_rejected",
  "access_denied",
  "rate_limited",
  "unreachable",
]);

function abortError(): Error {
  return Object.assign(new Error("aborted"), { name: "AbortError" });
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

/** Lỗi của một lần gọi AI → `AbortError` (khi `aborted`) hoặc `TranslationFailure`. `diagnostic` → `stderrTail` (chỉ log local). */
export function aiTranslationErrorOf(e: AiCallFailure, messages: AiTranslationMessages): Error {
  if (e.reason === "aborted") return abortError();
  if (e.reason === "bad_output" && e.outputLimitReached) {
    return new TranslationFailure("output_too_large", messages.output_too_large, undefined, e.diagnostic || undefined);
  }
  const reason = TRANSLATION_REASON[e.reason];
  const message = e.hasCustomMessage ? e.message : messages[reason];
  const detail = DETAIL_REASONS.has(e.reason) ? e.reason : undefined;
  return new TranslationFailure(reason, message, detail, e.diagnostic || undefined);
}

/** Thiết lập của một lần dịch qua provider. */
export interface AiTranslationSettings {
  readonly provider: AiProvider;
  readonly maxInputChars: number;
  readonly credential?: AiCredential;
  readonly timeoutMs?: number;
  readonly messages: AiTranslationMessages;
}

/**
 * Dịch một request (đã được kiểm hợp lệ) qua `provider`. Các lần gọi con chạy tuần tự; một lần lỗi thì dừng, không trả một phần.
 * Không đọc file, env, không cache, không log. Dùng chung cho `AiTranslator` và `ClaudeCliTranslator`.
 */
export async function translateViaAiProvider(
  request: TranslationRequest,
  options: TranslateOptions | undefined,
  settings: AiTranslationSettings,
): Promise<TranslationResult> {
  const { messages } = settings;
  const prepared = request.segments.map((s) => ({ id: s.id, text: s.text, ...protect(s.text) }));
  const toSend = prepared.filter((p) => hasTranslatableText(p.masked));
  // Request đã được kiểm hợp lệ; gộp một tầng để chuẩn hoá và sắp theo khoá thuật ngữ (xác định).
  const glossary = mergeGlossary([], request.context.glossary);
  const plan = planBatches(
    toSend.map((p) => ({ id: p.id, masked: p.masked })),
    request.context.hint,
    glossary,
    request.direction,
    settings.maxInputChars,
  );
  if (!plan.ok) throw new TranslationFailure(plan.reason, messages.input_too_large);

  const spansById = new Map(prepared.map((p) => [p.id, p.spans]));
  const translated = new Map<string, string>();
  let model: string | null = null;
  let first = true;
  let outputTokens: number | undefined;
  for (const batch of plan.batches) {
    throwIfAborted(options?.signal);
    const terms = batchTerms(glossary, batch, request.direction);
    const systemPrompt = translationSystemPrompt(request.direction, { hasGlossary: terms.length > 0 });
    const stdin = buildTranslationStdin(request.context.hint, terms, batch, request.direction);
    const out = await runBatch(settings, systemPrompt, stdin, batch, spansById, options?.signal);
    if (first) model = out.model;
    first = false;
    if (out.outputTokens !== undefined) outputTokens = Math.max(outputTokens ?? 0, out.outputTokens);
    for (const [id, text] of out.texts) translated.set(id, text);
  }

  return {
    segments: request.segments.map((s) => ({ id: s.id, text: translated.get(s.id) ?? s.text })),
    model,
    ...(outputTokens !== undefined ? { outputTokens } : {}),
  };
}

async function runBatch(
  settings: AiTranslationSettings,
  systemPrompt: string,
  content: string,
  batch: ReadonlyArray<BatchItem>,
  spansById: ReadonlyMap<string, ReadonlyArray<string>>,
  signal?: AbortSignal,
): Promise<{ texts: Map<string, string>; model: string | null; outputTokens?: number }> {
  const { provider, credential, timeoutMs, messages } = settings;
  let result;
  try {
    result = await provider.call(
      {
        systemPrompt,
        content,
        outputSchema: TRANSLATION_OUTPUT_JSON_SCHEMA,
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
        ...(credential !== undefined ? { credential } : {}),
      },
      signal ? { signal } : {},
    );
  } catch (e) {
    if (e instanceof AiCallFailure) throw aiTranslationErrorOf(e, messages);
    throw e;
  }

  const bad = (detail: string) => new TranslationFailure("bad_output", messages.bad_output, detail);
  const parsed = TranslationOutputSchema.safeParse(result.output);
  if (!parsed.success) throw bad("invalid_schema");
  const byKey = new Map<string, string>();
  for (const s of parsed.data.segments) {
    if (byKey.has(s.id)) throw bad("duplicate_segment");
    byKey.set(s.id, s.translation);
  }
  const expected = new Set(batch.map((b) => b.key));
  for (const key of byKey.keys()) if (!expected.has(key)) throw bad("unexpected_segment");
  for (const key of expected) if (!byKey.has(key)) throw bad("missing_segment");

  const texts = new Map<string, string>();
  for (const item of batch) {
    const restored = restore(byKey.get(item.key)!, spansById.get(item.id) ?? []);
    if (!restored.ok) throw bad(restored.detail);
    texts.set(item.id, restored.text);
  }
  return { texts, model: result.model, ...(result.usage ? { outputTokens: result.usage.outputTokens } : {}) };
}

export interface AiTranslatorOptions {
  /** Provider bất kỳ của AI core (`claude-cli`, `anthropic-api`, giả). */
  readonly provider: AiProvider;
  /** Trần độ dài stdin mỗi lần gọi con (như `maxInputChars` của cấu hình Claude CLI). */
  readonly maxInputChars: number;
  /** Truyền vào mọi `provider.call`; vắng thì không truyền. */
  readonly credential?: AiCredential;
  /** Truyền vào mọi `provider.call`; vắng → mặc định của provider. */
  readonly timeoutMs?: number;
}

/**
 * Translator gọi model qua AI core (070, D-1): cùng prompt, chia lô và kiểm tra chặt cho mọi `AiProvider`.
 * Không đọc file, không đọc env, không cache, không log. Message lỗi không bao giờ chứa nội dung issue.
 */
export class AiTranslator implements Translator {
  constructor(private readonly options: AiTranslatorOptions) {
    if (!Number.isSafeInteger(options.maxInputChars) || options.maxInputChars <= 0) {
      throw new Error("AiTranslator: maxInputChars phải là số nguyên dương");
    }
  }

  async translate(request: TranslationRequest, options?: TranslateOptions): Promise<TranslationResult> {
    assertValidTranslationRequest(request);
    return translateViaAiProvider(request, options, { ...this.options, messages: AI_TRANSLATION_MESSAGES });
  }
}
