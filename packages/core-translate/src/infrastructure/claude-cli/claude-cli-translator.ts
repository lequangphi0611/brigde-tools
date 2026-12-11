import { assertValidTranslationRequest } from "../../application/translation-request.ts";
import { TranslationFailure } from "../../application/translation-failure.ts";
import type { TranslateOptions, TranslationRequest, TranslationResult, Translator } from "../../application/translator.port.ts";
import { mergeGlossary } from "../../domain/glossary.ts";
import { hasTranslatableText, protect, restore } from "../../domain/protected-spans.ts";
import { AiCallFailure, ClaudeCliProvider, loadCliConfig, type AiProvider } from "@app/ai-core";
import { batchTerms, planBatches, type BatchItem } from "./chunking.ts";
import {
  buildTranslationStdin,
  TRANSLATION_OUTPUT_JSON_SCHEMA,
  TranslationOutputSchema,
  translationSystemPrompt,
} from "./translation-prompt.ts";

function abortError(): Error {
  return Object.assign(new Error("aborted"), { name: "AbortError" });
}

type MappedReason = "timeout" | "process_failed" | "bad_output";

const FAILURE_MESSAGE = {
  timeout: "Claude CLI chạy quá thời gian cho phép",
  process_failed: "Claude CLI chạy thất bại",
  bad_output: "Claude CLI trả kết quả không hợp lệ",
} as const satisfies Record<MappedReason, string>;

/**
 * `AiCallFailureReason` → lý do `TranslationFailure` (tập lý do dịch không đổi). `credential_unsupported` và các lý do của
 * provider gọi gateway (069) không xảy ra với CLI (không truyền credential); vẫn map an toàn thành `process_failed`.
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

/** Lỗi của một lần gọi AI → `AbortError` (khi `aborted`) hoặc `TranslationFailure`. Chỉ export cho test, không ở API công khai. */
export function translationErrorOf(e: AiCallFailure): Error {
  if (e.reason === "aborted") return abortError();
  const reason = TRANSLATION_REASON[e.reason];
  const message = e.hasCustomMessage ? e.message : FAILURE_MESSAGE[reason];
  return new TranslationFailure(reason, message, undefined, e.diagnostic || undefined);
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

/**
 * Adapter `Translator` gọi `claude -p` (ADR-0003, ADR-0006). Đọc cấu hình mỗi lần dịch. Các lần gọi con chạy tuần tự.
 * Message lỗi không bao giờ chứa nội dung issue.
 */
export class ClaudeCliTranslator implements Translator {
  constructor(private readonly configPath: string) {}

  async translate(request: TranslationRequest, options?: TranslateOptions): Promise<TranslationResult> {
    assertValidTranslationRequest(request);
    const loaded = await loadCliConfig(this.configPath);
    if (!loaded.ok) throw new TranslationFailure("not_configured", loaded.problem, loaded.code, undefined, loaded.field);
    const config = loaded.config;
    const provider = new ClaudeCliProvider(config); // cấu hình đã đọc một lần, không đọc lại cho provider

    const prepared = request.segments.map((s) => ({ id: s.id, text: s.text, ...protect(s.text) }));
    const toSend = prepared.filter((p) => hasTranslatableText(p.masked));
    // Request đã được kiểm hợp lệ; gộp một tầng để chuẩn hoá và sắp theo khoá thuật ngữ (xác định).
    const glossary = mergeGlossary([], request.context.glossary);
    const plan = planBatches(
      toSend.map((p) => ({ id: p.id, masked: p.masked })),
      request.context.hint,
      glossary,
      request.direction,
      config.maxInputChars,
    );
    if (!plan.ok) throw new TranslationFailure(plan.reason, "Nội dung vượt giới hạn độ dài gửi tới Claude CLI");

    const spansById = new Map(prepared.map((p) => [p.id, p.spans]));
    const translated = new Map<string, string>();
    let model: string | null = null;
    let first = true;
    for (const batch of plan.batches) {
      throwIfAborted(options?.signal);
      const terms = batchTerms(glossary, batch, request.direction);
      const systemPrompt = translationSystemPrompt(request.direction, { hasGlossary: terms.length > 0 });
      const stdin = buildTranslationStdin(request.context.hint, terms, batch, request.direction);
      const out = await this.runBatch(provider, systemPrompt, stdin, batch, spansById, options?.signal);
      if (first) model = out.model;
      first = false;
      for (const [id, text] of out.texts) translated.set(id, text);
    }

    return {
      segments: request.segments.map((s) => ({ id: s.id, text: translated.get(s.id) ?? s.text })),
      model,
    };
  }

  private async runBatch(
    provider: AiProvider,
    systemPrompt: string,
    stdin: string,
    batch: ReadonlyArray<BatchItem>,
    spansById: ReadonlyMap<string, ReadonlyArray<string>>,
    signal?: AbortSignal,
  ): Promise<{ texts: Map<string, string>; model: string | null }> {
    let result;
    try {
      result = await provider.call(
        { systemPrompt, content: stdin, outputSchema: TRANSLATION_OUTPUT_JSON_SCHEMA },
        signal ? { signal } : {},
      );
    } catch (e) {
      if (e instanceof AiCallFailure) {
        throw translationErrorOf(e);
      }
      throw e;
    }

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
    return { texts, model: result.model };
  }
}

function bad(detail: string): TranslationFailure {
  return new TranslationFailure("bad_output", FAILURE_MESSAGE.bad_output, detail);
}
