import type { SlackUnreachableReason } from "../../../../shared/ports/slack-gateway.port.ts";

/**
 * Phân loại lỗi mạng của lời gọi Slack (170). Chép từ bộ phân loại của worklog-assistant (`jira-network-error.ts`) vì tool không được
 * import tool khác; thêm `reset` và `proxy`. Thuần: đọc `code`, `name` của lỗi (theo chuỗi `cause` và `errors`) và chỉ so `message` với
 * mẫu từ chối của proxy (undici: "Proxy response (403) !== 200 when HTTP Tunneling", đo ở Node 22.24); không bao giờ trả `message`.
 */
const CODE_REASON: Readonly<Record<string, SlackUnreachableReason>> = {
  ETIMEDOUT: "timeout",
  UND_ERR_CONNECT_TIMEOUT: "timeout",
  UND_ERR_HEADERS_TIMEOUT: "timeout",
  UND_ERR_BODY_TIMEOUT: "timeout",
  ENOTFOUND: "dns",
  EAI_AGAIN: "dns",
  ECONNREFUSED: "refused",
  ECONNRESET: "reset",
  UND_ERR_SOCKET: "reset",
};

const TLS_CODE = /^(CERT_|ERR_TLS_|ERR_SSL_|ERR_OSSL_|SELF_SIGNED_CERT|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_|HOSTNAME_MISMATCH)/;
const TIMEOUT_NAMES = new Set(["TimeoutError", "AbortError"]);
const MAX_NODES = 16;

function reasonOfNode(node: object): SlackUnreachableReason | null {
  const code = (node as { code?: unknown }).code;
  if (typeof code === "string") {
    const mapped = CODE_REASON[code];
    if (mapped) return mapped;
    if (TLS_CODE.test(code)) return "tls";
  }
  const message = (node as { message?: unknown }).message;
  if (typeof message === "string" && /^Proxy response \(\d{3}\)/.test(message)) return "proxy";
  const name = (node as { name?: unknown }).name;
  if (typeof name === "string" && TIMEOUT_NAMES.has(name)) return "timeout";
  return null;
}

export function classifySlackNetworkError(error: unknown): SlackUnreachableReason {
  const queue: unknown[] = [error];
  const seen = new Set<unknown>();
  while (queue.length > 0 && seen.size < MAX_NODES) {
    const node = queue.shift();
    if (node === null || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    const reason = reasonOfNode(node);
    if (reason) return reason;
    queue.push((node as { cause?: unknown }).cause);
    const errors = (node as { errors?: unknown }).errors;
    if (Array.isArray(errors)) queue.push(...errors);
  }
  return "network";
}
