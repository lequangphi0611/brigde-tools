import { z } from "zod";
import { classifyNetworkError, type NetworkFailureKind } from "./network-error.ts";
import { createLiteLlmProbeClient, defaultSdkLoader, type AuthHeaderKind, type FetchLike, type SdkLoader, type SdkModule } from "./litellm-probe-client.ts";
import { isClaudeId, safeErrorCode, safeErrorType, safeLiteLlmVersion, safeModel, safeStopReason } from "./safe-values.ts";

/** Phép thử Messages API qua LiteLLM (064). Không phải provider: không đi qua port `AiProvider`. Không bao giờ trả `message` của lỗi hay nội dung model. */

export const LITELLM_CHECK_FAKE_TOKEN = "litellm-check-invalid-token";
export const LITELLM_CHECK_BAD_URL = "https://litellm-check.invalid";
export const LITELLM_CHECK_FALLBACK_MODEL = "claude-litellm-check";

/** Prompt cố định, không chứa dữ liệu công ty. */
export const PROBE_PROMPTS = {
  plain: { user: "Reply with exactly one word: ok", maxTokens: 16 },
  structured: { user: "Return the JSON object with the key answer set to ok.", maxTokens: 64 },
  promptSystem: 'Respond with a single JSON object and nothing else: {"answer":"ok"}. The "answer" key is a string that must be exactly "ok". No prose, no code fence.',
} as const;

export const PROBE_SCHEMA = {
  type: "object",
  properties: { answer: { type: "string", enum: ["ok"] } },
  required: ["answer"],
  additionalProperties: false,
} as const;

const probeZod = z.strictObject({ answer: z.literal("ok") });

export type ProbeMode = "plain" | "output_config" | "prompt";
export type JsonShape = "strict" | "fenced" | "not_json";

export interface ProbeTarget {
  baseUrl: string;
  token: string;
  authHeader: AuthHeaderKind;
  timeoutMs: number;
  fetch?: FetchLike;
  loadSdk?: SdkLoader;
}

export type ProbeFailure =
  | { outcome: "http"; status: number; type: string | null; errorCode: string | null; ms: number }
  | { outcome: "network"; kind: NetworkFailureKind; cause: string | null; ms: number }
  | { outcome: "sdk_missing" };

export type ModelsProbeResult =
  | { outcome: "ok"; status: number; ms: number; total: number; claudeIds: string[]; claudeCount: number; otherCount: number; litellmVersion: string }
  | ProbeFailure;

/** Kết quả `listLiteLlmModels` (068): mọi `data[].id` theo thứ tự gateway (tối đa `MODELS_LIST_MAX`), không lọc, không gộp trùng. */
export type ModelsListResult = { outcome: "ok"; status: number; ms: number; ids: string[] } | ProbeFailure;

/** Số id tối đa `listLiteLlmModels` giữ (phần đầu theo thứ tự gateway). */
export const MODELS_LIST_MAX = 2000;

export type MessagesProbeResult =
  | {
      outcome: "ok";
      status: 200;
      ms: number;
      model: string;
      stopReason: string;
      inputTokens: number;
      outputTokens: number;
      textBlocks: number;
      json?: JsonShape;
      schema?: "ok" | "mismatch";
    }
  | ProbeFailure;

const now = () => performance.now();
const intOrZero = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.min(Math.trunc(n), 1_000_000_000) : 0);

/** Phiên bản SDK đang nạp, hoặc `missing` nếu không nạp được. */
export async function probeSdkVersion(loadSdk: SdkLoader = defaultSdkLoader): Promise<string> {
  try {
    const mod = await loadSdk();
    const v = (mod as { VERSION?: unknown }).VERSION;
    if (typeof v === "string" && /^\d+\.\d+\.\d+/.test(v)) return v;
    const { createRequire } = await import("node:module");
    const pkg = createRequire(import.meta.url)("@anthropic-ai/sdk/package.json") as { version?: unknown };
    return typeof pkg.version === "string" && /^\d+\.\d+\.\d+/.test(pkg.version) ? pkg.version : "unknown";
  } catch {
    return "missing";
  }
}

async function withClient<T>(
  target: ProbeTarget,
  run: (client: Awaited<ReturnType<typeof createLiteLlmProbeClient>>, sdk: SdkModule, start: number) => Promise<T>,
): Promise<T | { outcome: "sdk_missing" } | ProbeFailure> {
  let sdk: SdkModule;
  try {
    sdk = await (target.loadSdk ?? defaultSdkLoader)();
  } catch {
    return { outcome: "sdk_missing" };
  }
  const client = await createLiteLlmProbeClient({ ...target, loadSdk: () => Promise.resolve(sdk) });
  const start = now();
  try {
    return await run(client, sdk, start);
  } catch (error) {
    return failureOf(error, sdk, Math.round(now() - start));
  }
}

function failureOf(error: unknown, sdk: SdkModule, ms: number): ProbeFailure {
  if (error instanceof sdk.APIError) {
    if (typeof error.status === "number") {
      return { outcome: "http", status: error.status, type: safeErrorType(error.type), errorCode: safeErrorCode(error.errorCode), ms };
    }
    const net = classifyNetworkError(error);
    return { outcome: "network", kind: net.kind, cause: net.cause, ms };
  }
  throw error;
}

/** Bắt bản sao `Response` thô: trang của SDK chuẩn hoá `data`, không phân biệt được body sai dạng. */
function capturingFetch(target: ProbeTarget): { fetch: FetchLike; raw: () => Response | null } {
  let raw: Response | null = null;
  const inner: FetchLike = target.fetch ?? ((input, init) => globalThis.fetch(input, init));
  return {
    fetch: async (input, init) => {
      const res = await inner(input, init);
      raw = res.clone();
      return res;
    },
    raw: () => raw,
  };
}

/** Đọc `data[].id` từ body thô; `null` khi body không phải mảng `data` gồm id chuỗi. */
async function idsOf(res: Response | null): Promise<string[] | null> {
  let body: unknown = null;
  try {
    body = await res?.json();
  } catch {
    body = null;
  }
  const items = (body as { data?: unknown } | null)?.data;
  const ids = Array.isArray(items) ? items.map((d) => (d as { id?: unknown } | null)?.id) : null;
  return ids === null || ids.some((i) => typeof i !== "string") ? null : (ids as string[]);
}

export async function probeLiteLlmModels(target: ProbeTarget): Promise<ModelsProbeResult> {
  const cap = capturingFetch(target);
  return withClient<ModelsProbeResult>({ ...target, fetch: cap.fetch }, async (client, _sdk, start) => {
    await client.models.list();
    const ms = Math.round(now() - start);
    const res = cap.raw();
    const status = res?.status ?? 200;
    const ids = await idsOf(res);
    if (ids === null) return { outcome: "http", status, type: null, errorCode: "bad_output", ms };
    const claude = ids.filter(isClaudeId);
    return {
      outcome: "ok",
      status,
      ms,
      total: ids.length,
      claudeIds: [...new Set(claude)].sort(),
      claudeCount: claude.length,
      otherCount: ids.length - claude.length,
      litellmVersion: safeLiteLlmVersion(res?.headers.get("x-litellm-version")),
    };
  });
}

/**
 * `GET /v1/models` một trang (068): trả mọi id (không lọc `claude-*`) theo thứ tự gateway, tối đa `MODELS_LIST_MAX`.
 * Cùng client có rào của 064 (khoá origin, lọc header, không redirect, không retry, không đọc env). 3xx → `http` với status đó.
 * Không theo `has_more`. Không bao giờ trả `message` của lỗi.
 */
export async function listLiteLlmModels(target: ProbeTarget & { signal?: AbortSignal }): Promise<ModelsListResult> {
  const cap = capturingFetch(target);
  return withClient<ModelsListResult>({ ...target, fetch: cap.fetch }, async (client, _sdk, start) => {
    await client.models.list({}, target.signal ? { signal: target.signal } : undefined);
    const ms = Math.round(now() - start);
    const res = cap.raw();
    const status = res?.status ?? 200;
    const ids = await idsOf(res);
    if (ids === null) return { outcome: "http", status, type: null, errorCode: "bad_output", ms };
    return { outcome: "ok", status, ms, ids: ids.slice(0, MODELS_LIST_MAX) };
  });
}

function analyseJson(text: string): { json: JsonShape; schema?: "ok" | "mismatch" } {
  const trimmed = text.trim();
  let shape: JsonShape = "strict";
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    const fence = /^```(?:json)?[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/.exec(trimmed);
    try {
      if (fence === null) throw new Error("no fence");
      value = JSON.parse((fence[1] as string).trim());
      shape = "fenced";
    } catch {
      return { json: "not_json" };
    }
  }
  return { json: shape, schema: probeZod.safeParse(value).success ? "ok" : "mismatch" };
}

export async function probeLiteLlmMessages(target: ProbeTarget & { model: string; mode: ProbeMode }): Promise<MessagesProbeResult> {
  return withClient<MessagesProbeResult>(target, async (client, _sdk, start) => {
    const { mode, model } = target;
    const message =
      mode === "plain"
        ? await client.messages.create({ model, max_tokens: PROBE_PROMPTS.plain.maxTokens, messages: [{ role: "user", content: PROBE_PROMPTS.plain.user }] })
        : mode === "output_config"
          ? await client.messages.create({
              model,
              max_tokens: PROBE_PROMPTS.structured.maxTokens,
              messages: [{ role: "user", content: PROBE_PROMPTS.structured.user }],
              output_config: { format: { type: "json_schema", schema: PROBE_SCHEMA as unknown as Record<string, unknown> } },
            })
          : await client.messages.create({
              model,
              max_tokens: PROBE_PROMPTS.structured.maxTokens,
              system: PROBE_PROMPTS.promptSystem,
              messages: [{ role: "user", content: PROBE_PROMPTS.structured.user }],
            });
    const ms = Math.round(now() - start);
    const m = message as unknown as { type?: unknown; content?: unknown } | null;
    if (m === null || typeof m !== "object" || m.type !== "message" || !Array.isArray(m.content)) {
      return { outcome: "http", status: 200, type: null, errorCode: "bad_output", ms };
    }
    const texts = (m.content as unknown[]).filter((b): b is { type: "text"; text: string } => typeof b === "object" && b !== null && (b as { type?: unknown }).type === "text" && typeof (b as { text?: unknown }).text === "string");
    const base = {
      outcome: "ok" as const,
      status: 200 as const,
      ms,
      model: safeModel(message.model),
      stopReason: safeStopReason(message.stop_reason),
      inputTokens: intOrZero(message.usage?.input_tokens),
      outputTokens: intOrZero(message.usage?.output_tokens),
      textBlocks: texts.length,
    };
    return mode === "plain" ? base : { ...base, ...analyseJson(texts.map((t) => t.text).join("")) };
  });
}
