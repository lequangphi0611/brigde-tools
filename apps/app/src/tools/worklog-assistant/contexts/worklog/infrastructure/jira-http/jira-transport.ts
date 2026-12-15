import type { JiraBaseUrl, JiraCallOptions, JiraUnreachableReason } from "../../../../shared/ports/jira-gateway.port.ts";
import { classifyJiraNetworkError } from "./jira-network-error.ts";

/**
 * Vận chuyển an toàn dùng chung cho mọi biến thể của `HttpJiraGateway` (088 D-4, ADR-0044; tách ra ở 102 D-1, ADR-0047, không đổi hành vi):
 * đúng một request mỗi lần gọi, `redirect: "manual"`, `credentials: "omit"`, khoá origin, thân có trần, lỗi mạng → mã. Không biết phiên bản
 * REST, header xác thực hay dạng thân của endpoint nào: biến thể truyền vào.
 */

/** Đọc tối đa 64 KiB thân response của `serverInfo`/`myself` (088 D-4); dài hơn → `not_jira`. Cũng là trần thân lỗi 4xx/5xx của POST. */
export const JIRA_MAX_BODY_BYTES = 64 * 1024;

export type JiraFetch = (input: string, init: RequestInit) => Promise<Response>;

/** Thân response tối đa `max` byte; dài hơn → `null` (huỷ đọc). Lỗi đọc (timeout, mất kết nối) ném ra. */
export async function readLimited(res: Response, max: number): Promise<string | null> {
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

/**
 * Kết quả của một request: thân 2xx (đã giới hạn), thân quá lớn, mã khác 2xx, không có response. Với mã khác 2xx, `text` chỉ có khi người
 * gọi xin đọc thân lỗi (096 `addWorklog`, mã 4xx/5xx, ≤ 64 KiB); còn lại thân bị bỏ, không đọc.
 */
export type Sent =
  | { readonly kind: "body"; readonly text: string }
  | { readonly kind: "too_big" }
  | { readonly kind: "status"; readonly status: number; readonly text?: string }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Request của `sendJiraRequest`: `GET` (mặc định) hoặc `POST` thân JSON (đọc thân lỗi 4xx/5xx). */
export type SendRequest = { readonly method: "GET" } | { readonly method: "POST"; readonly json: string };

/** Header thêm của một request: chỉ `authorization` (biến thể dựng giá trị). */
export interface SendHeaders {
  readonly authorization?: string;
}

/** Signal của một lời gọi một request: `AbortSignal.timeout(opts.timeoutMs)` gộp signal của người gọi (huỷ → `unreachable` `timeout`). */
export function callSignalOf(opts: JiraCallOptions): AbortSignal {
  const timeout = AbortSignal.timeout(opts.timeoutMs);
  return opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
}

/**
 * Đúng một request tới `<baseUrl><path>` (khung chung của mọi endpoint, ADR-0044): `GET` mặc định, `POST` thân JSON (thêm đúng header
 * `content-type`); `Accept: application/json`, header thêm chỉ là `authorization`; `redirect: "manual"`, `credentials: "omit"`;
 * khoá origin; `signal` huỷ cả kết nối lẫn đọc thân. Thân lỗi 4xx/5xx chỉ đọc khi là POST (≤ 64 KiB; đọc hỏng → không có thân). Không ném.
 */
export async function sendJiraRequest(
  fetchOption: JiraFetch | undefined,
  baseUrl: JiraBaseUrl,
  path: string,
  extra: SendHeaders,
  signal: AbortSignal,
  maxBytes: number,
  request: SendRequest = { method: "GET" },
): Promise<Sent> {
  const url = new URL(`${baseUrl}${path}`);
  if (url.origin !== new URL(baseUrl).origin) return { kind: "unreachable", reason: "network" }; // không thể xảy ra với địa chỉ đã kiểm
  const fetchImpl: JiraFetch = fetchOption ?? ((input, init) => globalThis.fetch(input, init));
  try {
    const headers: Record<string, string> = { accept: "application/json", ...extra };
    const init: RequestInit =
      request.method === "GET"
        ? { method: "GET", headers, redirect: "manual", credentials: "omit", signal }
        : { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: request.json, redirect: "manual", credentials: "omit", signal };
    const res = await fetchImpl(url.href, init);
    const status = res.status;
    if (status >= 200 && status < 300) {
      const text = await readLimited(res, maxBytes);
      return text === null ? { kind: "too_big" } : { kind: "body", text };
    }
    if (request.method === "POST" && status >= 400) {
      const text = await readLimited(res, JIRA_MAX_BODY_BYTES).catch(() => null);
      return text === null ? { kind: "status", status } : { kind: "status", status, text };
    }
    await res.body?.cancel().catch(() => {});
    return { kind: "status", status };
  } catch (error) {
    return { kind: "unreachable", reason: classifyJiraNetworkError(error) };
  }
}
