import type { Anthropic } from "@anthropic-ai/sdk";
import type { AiAuthHeader } from "../../application/ai-provider.port.ts";

/**
 * Client SDK cho phép thử LiteLLM (064, D-3). Luật: đúng một credential tường minh, base URL tường minh,
 * không đọc credential/base URL/header từ env hay file của máy, không retry, không theo redirect, SDK không ghi log.
 */

/** Cùng kiểu với `AiAuthHeader` của port (069). */
export type AuthHeaderKind = AiAuthHeader;
export type SdkModule = typeof import("@anthropic-ai/sdk");
export type SdkLoader = () => Promise<SdkModule>;
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export const defaultSdkLoader: SdkLoader = () => import("@anthropic-ai/sdk");

export interface LiteLlmProbeClientOptions {
  /** URL tuyệt đối https đã kiểm; KHÔNG kèm `/v1` (SDK tự thêm `/v1/...`). */
  baseUrl: string;
  token: string;
  authHeader: AuthHeaderKind;
  timeoutMs: number;
  fetch?: FetchLike;
  loadSdk?: SdkLoader;
}

/** Header SDK được phép gửi; mọi header khác (kể cả từ `ANTHROPIC_CUSTOM_HEADERS`) bị bỏ ở lớp `fetch`. */
export const ALLOWED_HEADERS = /^(content-type|accept|accept-encoding|anthropic-version|anthropic-beta|user-agent|content-length|x-stainless-[a-z0-9-]+)$/;

function customHeaderNames(): Set<string> {
  const names = new Set<string>();
  for (const line of (process.env["ANTHROPIC_CUSTOM_HEADERS"] ?? "").split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) names.add(line.slice(0, i).trim().toLowerCase());
  }
  return names;
}

function urlOf(input: string | URL | Request): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

/** Bọc `fetch`: chỉ cho request tới origin của base URL, chỉ giữ header trong danh sách cho phép, đặt header xác thực tường minh. */
export function guardedFetch(inner: FetchLike, opts: { baseUrl: string; token: string; authHeader: AuthHeaderKind }): FetchLike {
  const origin = new URL(opts.baseUrl).origin;
  const blocked = customHeaderNames();
  return async (input, init) => {
    if (new URL(urlOf(input)).origin !== origin) throw new Error("origin_blocked");
    const headers = new Headers(init?.headers);
    for (const name of [...headers.keys()]) {
      if (blocked.has(name) || !ALLOWED_HEADERS.test(name)) headers.delete(name);
    }
    if (opts.authHeader === "bearer") headers.set("authorization", `Bearer ${opts.token}`);
    else headers.set("x-api-key", opts.token);
    return inner(input, { ...init, headers, redirect: "manual" });
  };
}

export async function createLiteLlmProbeClient(options: LiteLlmProbeClientOptions): Promise<Anthropic> {
  const sdk = await (options.loadSdk ?? defaultSdkLoader)();
  const inner: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const AnthropicClient = sdk.Anthropic;
  return new AnthropicClient({
    baseURL: options.baseUrl,
    authToken: options.token,
    maxRetries: 0,
    timeout: options.timeoutMs,
    logLevel: "off",
    logger: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
    openTelemetry: false,
    fetchOptions: { redirect: "manual" },
    ...(options.authHeader === "x-api-key" ? { defaultHeaders: { authorization: null, "x-api-key": options.token } } : {}),
    fetch: guardedFetch(inner, options),
  });
}
