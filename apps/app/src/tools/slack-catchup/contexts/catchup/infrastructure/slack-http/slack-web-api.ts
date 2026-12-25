import { isSlackReadMethod, type SlackReadMethod } from "../../domain/slack-read-methods.ts";
import { parseSlackScopeHeader } from "../../domain/slack-scopes.ts";
import type { SlackCallFailure, SlackUserToken } from "../../../../shared/ports/slack-gateway.port.ts";
import { classifySlackNetworkError } from "./slack-network-error.ts";

/**
 * Vận chuyển Slack Web API (170 AC-1, AC-2, ADR-0070). Nơi duy nhất (code không phải test) biết địa chỉ API của Slack.
 * - Chỉ method trong `SLACK_READ_METHODS`; method khác ném `SlackMethodBlockedError` trước khi gửi (lỗi lập trình, kể cả khi ép kiểu).
 * - Đúng một request `POST https://slack.com/api/<method>`, thân `application/x-www-form-urlencoded`, `redirect: "manual"`,
 *   `credentials: "omit"`; token chỉ ở header `Authorization`. 3xx → `redirected`, không theo.
 * - Thân response có trần `SLACK_MAX_BODY_BYTES`; quá trần → `bad_response`. Không ném cho lỗi mạng hay lỗi Slack.
 */
export const SLACK_API_ORIGIN = "https://slack.com";
export const SLACK_MAX_BODY_BYTES = 8 * 1024 * 1024;

export class SlackMethodBlockedError extends Error {
  constructor() {
    super("Slack method ngoài danh sách đọc bị chặn");
    this.name = "SlackMethodBlockedError";
  }
}

export type SlackFetch = (input: string, init: RequestInit) => Promise<Response>;

export type SlackWebApiResult =
  | { readonly ok: true; readonly body: Readonly<Record<string, unknown>>; readonly scopes: readonly string[] | null }
  | { readonly ok: false; readonly failure: SlackCallFailure };

/** Mã lỗi của Slack an toàn để in (170 AC-12). */
export function printableSlackCode(code: unknown): string {
  return typeof code === "string" && /^[a-z0-9_]{1,40}$/.test(code) ? code : "other";
}

function retryAfterOf(value: string | null): number | null {
  if (value === null || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim());
}

async function readLimited(res: Response, max: number): Promise<string | null> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function callSlackWebApi(
  fetchImpl: SlackFetch,
  method: SlackReadMethod,
  token: SlackUserToken | null,
  params: Readonly<Record<string, string>>,
  signal: AbortSignal,
  maxBytes: number = SLACK_MAX_BODY_BYTES,
): Promise<SlackWebApiResult> {
  if (!isSlackReadMethod(method)) throw new SlackMethodBlockedError();
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/x-www-form-urlencoded; charset=utf-8" };
  if (token !== null) headers["authorization"] = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetchImpl(`${SLACK_API_ORIGIN}/api/${method}`, {
      method: "POST",
      headers,
      body: new URLSearchParams(params).toString(),
      redirect: "manual",
      credentials: "omit",
      signal,
    });
  } catch (error) {
    return { ok: false, failure: { kind: "unreachable", reason: classifySlackNetworkError(error) } };
  }
  try {
    const status = res.status;
    if (status === 429) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, failure: { kind: "rate_limited", retryAfterSec: retryAfterOf(res.headers.get("retry-after")) } };
    }
    if (status >= 300 && status < 400) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, failure: { kind: "redirected" } };
    }
    if (status < 200 || status >= 300) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, failure: { kind: "http_status", status } };
    }
    const text = await readLimited(res, maxBytes);
    if (text === null) return { ok: false, failure: { kind: "bad_response" } };
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return { ok: false, failure: { kind: "bad_response" } };
    }
    if (body === null || typeof body !== "object" || Array.isArray(body)) return { ok: false, failure: { kind: "bad_response" } };
    const record = body as Record<string, unknown>;
    if (record["ok"] !== true) {
      if (record["error"] === "ratelimited") return { ok: false, failure: { kind: "rate_limited", retryAfterSec: retryAfterOf(res.headers.get("retry-after")) } };
      return { ok: false, failure: { kind: "slack_error", code: printableSlackCode(record["error"]) } };
    }
    return { ok: true, body: record, scopes: parseSlackScopeHeader(res.headers.get("x-oauth-scopes")) };
  } catch (error) {
    return { ok: false, failure: { kind: "unreachable", reason: classifySlackNetworkError(error) } };
  }
}
