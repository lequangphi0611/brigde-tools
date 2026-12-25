import { AiCallFailure } from "../../application/ai-call-failure.ts";
import type { AiCallOptions, AiCallRequest, AiCallResult, AiCredential, AiProvider } from "../../application/ai-provider.port.ts";
import { createLiteLlmProbeClient, defaultSdkLoader, type AuthHeaderKind, type FetchLike, type SdkLoader, type SdkModule } from "./litellm-probe-client.ts";
import { classifyNetworkError } from "./network-error.ts";
import { safeErrorCode, safeErrorType, safeStopReason } from "./safe-values.ts";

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
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null;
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

/** Dấu hiệu "hết hạn mức" trong `error.type` (ở mọi status). Cần kiểm chứng mã thật của LiteLLM (spec 069, Phản biện 9). */
const QUOTA_TYPES = new Set(["billing_error", "budget_exceeded"]);

/** Chỉ dẫn cố định khi lùi sang JSON qua prompt (D-4); JSON Schema nối ngay sau. */
export const PROMPT_JSON_INSTRUCTION =
  "Respond with exactly one JSON object that conforms to the following JSON Schema. Output only the JSON object: no prose, no explanation, no code fence.";

function shouldFallBack(e: unknown, sdk: SdkModule): boolean {
  if (!(e instanceof sdk.APIError) || e.status !== 400) return false;
  const type: unknown = e.type;
  return !(typeof type === "string" && QUOTA_TYPES.has(type));
}

/** Status có thể hết sau khi chờ: bị giới hạn tần suất, quá tải. */
const WAITABLE_STATUSES = new Set([429, 503, 529]);

/** `Retry-After` dạng số giây; dạng ngày, vắng hay sai → `null`. */
function retryAfterSecOf(headers: unknown): number | null {
  const raw: unknown = headers instanceof Headers ? headers.get("retry-after") : null;
  return typeof raw === "string" && /^\d{1,6}(\.\d{1,3})?$/.test(raw.trim()) ? Math.ceil(Number(raw)) : null;
}

const tokenCount = (n: unknown): number | null => (typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null);

/** Token đầu vào của cả lần gọi: `input_tokens` của Messages API không gồm phần đọc hay ghi cache nên phải cộng lại. */
function inputTokensOf(usage: Record<string, unknown>): number | null {
  const input = tokenCount(usage["input_tokens"]);
  return input === null ? null : input + (tokenCount(usage["cache_read_input_tokens"]) ?? 0) + (tokenCount(usage["cache_creation_input_tokens"]) ?? 0);
}

function safeClassName(e: unknown): string {
  const name = typeof e === "object" && e !== null ? (e as { constructor?: { name?: unknown } }).constructor?.name : undefined;
  return typeof name === "string" && /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(name) ? name : "other";
}

/**
 * Lỗi của SDK ở một lần gửi → `AiCallFailure`. Chỉ đọc status (số), `type`/`errorCode` đã lọc, `code` mạng đã lọc; không đọc `message`.
 * `transportError`: lỗi `fetch` ném ra mà không do signal bị huỷ (SDK 1.19 không gắn nó vào `APIConnectionTimeoutError`).
 */
function failureOf(e: unknown, sdk: SdkModule, mode: Mode, timeoutMs: number, transportError: unknown): AiCallFailure {
  if (e instanceof AiCallFailure) return e;
  if (e instanceof sdk.APIError) {
    const status: unknown = e.status;
    if (typeof status === "number") {
      const rawType: unknown = e.type;
      const quota = typeof rawType === "string" && QUOTA_TYPES.has(rawType);
      const type = quota ? (rawType as string) : safeErrorType(rawType);
      const code = safeErrorCode(e.errorCode);
      const diagnostic = [`status=${status}`, ...(type !== null ? [`type=${type}`] : []), ...(code !== null ? [`code=${code}`] : []), `mode=${mode}`].join(" ");
      const reason = quota || status === 429 || status === 402 ? "rate_limited" : status === 401 ? "key_rejected" : status === 403 ? "access_denied" : "process_failed";
      const retryAfterSec = !quota && WAITABLE_STATUSES.has(status) ? retryAfterSecOf(e.headers) : null;
      return new AiCallFailure(reason, undefined, diagnostic, false, retryAfterSec);
    }
    if (e instanceof sdk.APIConnectionTimeoutError) {
      // Đồng hồ hạn của provider chưa nổ (đã kiểm trước) mà runtime báo timeout kết nối (undici UND_ERR_CONNECT_TIMEOUT ~10 s, hay gặp qua proxy).
      if (transportError !== undefined) return new AiCallFailure("timeout", undefined, `network=timeout cause=${classifyNetworkError(transportError).cause ?? "none"}`);
      return new AiCallFailure("timeout", undefined, `ms=${timeoutMs}`);
    }
    if (e instanceof sdk.APIUserAbortError) return new AiCallFailure("aborted");
    const net = classifyNetworkError(e);
    return new AiCallFailure("unreachable", undefined, `network=${net.kind} cause=${net.cause ?? "none"}`);
  }
  return new AiCallFailure("process_failed", undefined, safeClassName(e));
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
    const callerSignal = options.signal;
    if (callerSignal?.aborted) throw new AiCallFailure("aborted");
    const credential = checkCredential(request.credential);
    if (credential === null) throw new AiCallFailure("credential_unsupported", ANTHROPIC_API_CREDENTIAL_MESSAGE);
    const sdk = await this.loadSdkUnless(callerSignal);
    if (callerSignal?.aborted) throw new AiCallFailure("aborted");

    // Hạn toàn lần gọi (gồm đọc body, parse): một controller gộp huỷ của bên gọi và đồng hồ hạn.
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const deadlineAt = Date.now() + timeoutMs;
    const stop = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      stop.abort();
    }, timeoutMs);
    const onCallerAbort = () => stop.abort();
    callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
    const stopFailure = (): AiCallFailure | null =>
      callerSignal?.aborted ? new AiCallFailure("aborted") : timedOut ? new AiCallFailure("timeout", undefined, `ms=${timeoutMs}`) : null;
    const stopped = new Promise<never>((_, reject) => {
      stop.signal.addEventListener("abort", () => reject(stopFailure() ?? new AiCallFailure("aborted")), { once: true });
    });
    stopped.catch(() => {});

    // Lỗi `fetch` không do signal bị huỷ, của lần gửi hiện tại: để phân biệt timeout kết nối của runtime với hạn của provider.
    let transportError: unknown;
    const inner: FetchLike = this.options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    const fetch: FetchLike = async (input, init) => {
      try {
        return await inner(input, init);
      } catch (e) {
        if (init?.signal?.aborted !== true) transportError = e;
        throw e;
      }
    };

    try {
      const client = await createLiteLlmProbeClient({ ...credential, timeoutMs, fetch, loadSdk: () => Promise.resolve(sdk) });
      const send = async (mode: Mode): Promise<AiCallResult> => {
        let raw: string;
        transportError = undefined;
        try {
          const res = await client.messages
            .create(this.bodyFor(mode, request, credential), {
              timeout: Math.max(1, deadlineAt - Date.now()),
              maxRetries: 0,
              signal: stop.signal,
            })
            .asResponse();
          raw = await res.text();
        } catch (e) {
          const stopErr = stopFailure();
          if (stopErr) throw stopErr;
          // Lùi đúng một lần sang JSON qua prompt khi lần structured bị 400 (trừ dấu hiệu hết hạn mức), D-4.
          if (mode === "output_config" && shouldFallBack(e, sdk)) return send("prompt");
          throw failureOf(e, sdk, mode, timeoutMs, transportError);
        }
        return this.readMessage(raw, credential, mode);
      };
      const work = send("output_config");
      work.catch(() => {});
      return await Promise.race([work, stopped]);
    } catch (e) {
      throw e instanceof AiCallFailure ? e : (stopFailure() ?? new AiCallFailure("process_failed", undefined, safeClassName(e)));
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    }
  }

  /** Body có đúng các khoá của D-3/D-4: không tools, tool_choice, stream, thinking, metadata, mcp_servers. Nội dung không bao giờ vào `system`. */
  private bodyFor(mode: Mode, request: AiCallRequest, credential: CheckedCredential) {
    const base = {
      model: credential.model,
      max_tokens: this.maxOutputTokens,
      messages: [{ role: "user" as const, content: request.content }],
    };
    return mode === "output_config"
      ? { ...base, system: request.systemPrompt, output_config: { format: { type: "json_schema" as const, schema: request.outputSchema as Record<string, unknown> } } }
      : { ...base, system: `${request.systemPrompt}\n\n${PROMPT_JSON_INSTRUCTION}\n${JSON.stringify(request.outputSchema)}` };
  }

  /** Nạp SDK (dùng chung giữa các lần gọi), đua với huỷ của bên gọi. */
  private loadSdkUnless(signal: AbortSignal | undefined): Promise<SdkModule> {
    const load = this.loadSdk();
    if (!signal) return load;
    return new Promise<SdkModule>((resolve, reject) => {
      const onAbort = () => reject(new AiCallFailure("aborted"));
      signal.addEventListener("abort", onAbort, { once: true });
      load.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
    });
  }

  private async loadSdk(): Promise<SdkModule> {
    if (this.sdk === null) {
      // Bọc để loader tiêm vào ném đồng bộ vẫn thành promise bị từ chối.
      const loader = this.options.loadSdk ?? defaultSdkLoader;
      const p = Promise.resolve().then(() => loader());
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
    const m = body as { type?: unknown; content?: unknown; stop_reason?: unknown; model?: unknown; usage?: Record<string, unknown> | null } | null;
    if (m === null || typeof m !== "object" || m.type !== "message" || !Array.isArray(m.content)) {
      throw new AiCallFailure("bad_output", undefined, `body=not_message mode=${mode}`);
    }
    const stop = m.stop_reason === undefined || m.stop_reason === null ? "none" : safeStopReason(m.stop_reason);
    const texts = (m.content as unknown[]).flatMap((b) =>
      typeof b === "object" && b !== null && (b as { type?: unknown }).type === "text" && typeof (b as { text?: unknown }).text === "string" ? [(b as { text: string }).text] : [],
    );
    const limit = stop === "max_tokens";
    if (texts.length === 0) throw new AiCallFailure("bad_output", undefined, `stop=${stop} json=no_text mode=${mode}`, limit);
    const parsed = parseJsonText(texts.join(""));
    const json = parsed.ok ? "ok" : "not_json";
    if (stop === "max_tokens" || stop === "refusal" || !parsed.ok) throw new AiCallFailure("bad_output", undefined, `stop=${stop} json=${json} mode=${mode}`, limit);
    const result: AiCallResult = { output: parsed.value, model: reportedModel(m.model) ?? credential.model };
    const usage = typeof m.usage === "object" && m.usage !== null ? m.usage : {};
    const out = tokenCount(usage["output_tokens"]);
    const input = inputTokensOf(usage);
    if (out !== null) result.usage = { outputTokens: out, ...(input !== null ? { inputTokens: input } : {}) };
    return result;
  }
}
