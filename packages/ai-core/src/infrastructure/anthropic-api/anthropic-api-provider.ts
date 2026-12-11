import { AiCallFailure } from "../../application/ai-call-failure.ts";
import type { AiCallOptions, AiCallRequest, AiCallResult, AiCredential, AiProvider } from "../../application/ai-provider.port.ts";
import { createLiteLlmProbeClient, defaultSdkLoader, type AuthHeaderKind, type FetchLike, type SdkLoader, type SdkModule } from "./litellm-probe-client.ts";
import { safeStopReason } from "./safe-values.ts";

/**
 * Provider `anthropic-api` (069, ADR-0041): một lần gọi Messages API qua LiteLLM bằng `@anthropic-ai/sdk`.
 * Credential (token, base URL https, model, kiểu header) truyền theo từng lần gọi; client có rào của 064 dựng mới mỗi lần gọi.
 * Không retry, không tool, không streaming, không log. `AiCallFailure` không bao giờ chứa token, base URL, model của credential,
 * nội dung, system prompt hay văn bản lỗi của gateway; không gắn `cause`.
 */

export const ANTHROPIC_API_CREDENTIAL_MESSAGE = "anthropic-api cần credential gồm token, baseUrl https và model";
export const DEFAULT_TIMEOUT_MS = 300_000;
export const DEFAULT_MAX_OUTPUT_TOKENS = 16_384;

export interface AnthropicApiProviderOptions {
  /** Hạn toàn lần gọi khi request không có `timeoutMs`. */
  defaultTimeoutMs?: number;
  /** `max_tokens` gửi gateway. */
  maxOutputTokens?: number;
  /** Chỉ để test tiêm. */
  fetch?: FetchLike;
  /** Chỉ để test tiêm. */
  loadSdk?: SdkLoader;
}

interface CheckedCredential {
  token: string;
  baseUrl: string;
  model: string;
  authHeader: AuthHeaderKind;
}

type Mode = "output_config" | "prompt";

function checkCredential(credential: AiCredential | undefined): CheckedCredential | null {
  if (!credential) return null;
  const { token, baseUrl, model } = credential;
  if (typeof token !== "string" || token.trim() === "") return null;
  if (typeof model !== "string" || model.trim() === "") return null;
  if (typeof baseUrl !== "string") return null;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  return { token, baseUrl, model, authHeader: credential.authHeader === "x-api-key" ? "x-api-key" : "bearer" };
}

/** Model gateway báo: chuỗi 1–200 ký tự không ký tự điều khiển; ngược lại `null`. */
function reportedModel(model: unknown): string | null {
  return typeof model === "string" && model.length >= 1 && model.length <= 200 && !/[\u0000-\u001f\u007f-\u009f]/.test(model) ? model : null;
}

/** Parse JSON nguyên văn (sau trim) hoặc bên trong đúng một code fence ```json / ```. */
function parseJsonText(text: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = text.trim();
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    const fence = /^```(?:json)?[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/.exec(trimmed);
    if (fence === null || (fence[1] as string).includes("```")) return { ok: false };
    try {
      return { ok: true, value: JSON.parse((fence[1] as string).trim()) };
    } catch {
      return { ok: false };
    }
  }
}

export class AnthropicApiProvider implements AiProvider {
  readonly id = "anthropic-api";
  private readonly defaultTimeoutMs: number;
  private readonly maxOutputTokens: number;
  private sdk: Promise<SdkModule> | null = null;

  constructor(private readonly options: AnthropicApiProviderOptions = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxOutputTokens = options.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  }

  async call(request: AiCallRequest, options: AiCallOptions = {}): Promise<AiCallResult> {
    if (options.signal?.aborted) throw new AiCallFailure("aborted");
    const credential = checkCredential(request.credential);
    if (credential === null) throw new AiCallFailure("credential_unsupported", ANTHROPIC_API_CREDENTIAL_MESSAGE);
    const sdk = await this.loadSdk();
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const client = await createLiteLlmProbeClient({ ...credential, timeoutMs, ...(this.options.fetch ? { fetch: this.options.fetch } : {}), loadSdk: () => Promise.resolve(sdk) });
    const mode: Mode = "output_config";
    const res = await client.messages
      .create(
        {
          model: credential.model,
          max_tokens: this.maxOutputTokens,
          system: request.systemPrompt,
          messages: [{ role: "user", content: request.content }],
          output_config: { format: { type: "json_schema", schema: request.outputSchema as Record<string, unknown> } },
        },
        { timeout: timeoutMs, maxRetries: 0, ...(options.signal ? { signal: options.signal } : {}) },
      )
      .asResponse();
    return this.readMessage(await res.text(), credential, mode);
  }

  private async loadSdk(): Promise<SdkModule> {
    if (this.sdk === null) {
      const p = (this.options.loadSdk ?? defaultSdkLoader)();
      this.sdk = p;
      p.catch(() => {
        if (this.sdk === p) this.sdk = null;
      });
    }
    try {
      return await this.sdk;
    } catch {
      throw new AiCallFailure("process_failed", undefined, "sdk_missing");
    }
  }

  private readMessage(raw: string, credential: CheckedCredential, mode: Mode): AiCallResult {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      body = null;
    }
    const m = body as { type?: unknown; content?: unknown; stop_reason?: unknown; model?: unknown } | null;
    if (m === null || typeof m !== "object" || m.type !== "message" || !Array.isArray(m.content)) {
      throw new AiCallFailure("bad_output", undefined, `body=not_message mode=${mode}`);
    }
    const stop = m.stop_reason === undefined || m.stop_reason === null ? "none" : safeStopReason(m.stop_reason);
    const texts = (m.content as unknown[]).flatMap((b) =>
      typeof b === "object" && b !== null && (b as { type?: unknown }).type === "text" && typeof (b as { text?: unknown }).text === "string" ? [(b as { text: string }).text] : [],
    );
    if (texts.length === 0) throw new AiCallFailure("bad_output", undefined, `stop=${stop} json=no_text mode=${mode}`);
    const parsed = parseJsonText(texts.join(""));
    const json = parsed.ok ? "ok" : "not_json";
    if (stop === "max_tokens" || stop === "refusal" || !parsed.ok) throw new AiCallFailure("bad_output", undefined, `stop=${stop} json=${json} mode=${mode}`);
    return { output: parsed.value, model: reportedModel(m.model) ?? credential.model };
  }
}
