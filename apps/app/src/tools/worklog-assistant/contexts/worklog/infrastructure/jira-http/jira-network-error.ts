import type { JiraUnreachableReason } from "../../../../shared/ports/jira-gateway.port.ts";

/**
 * Phân loại lỗi mạng của lời gọi Jira (088 D-4). Bộ phân loại riêng của tool (L13: tool không import `@app/ai-core`).
 * Thuần: chỉ đọc `code` kiểu chuỗi và `name` của lỗi (theo chuỗi `cause` và `errors` của AggregateError), không bao giờ trả `message`.
 */
const CODE_REASON: Readonly<Record<string, JiraUnreachableReason>> = {
  ETIMEDOUT: "timeout",
  UND_ERR_CONNECT_TIMEOUT: "timeout",
  UND_ERR_HEADERS_TIMEOUT: "timeout",
  UND_ERR_BODY_TIMEOUT: "timeout",
  ENOTFOUND: "dns",
  EAI_AGAIN: "dns",
  ECONNREFUSED: "refused",
};

/** Mã lỗi TLS/chứng chỉ của Node/OpenSSL. */
const TLS_CODE = /^(CERT_|ERR_TLS_|ERR_SSL_|ERR_OSSL_|SELF_SIGNED_CERT|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_|HOSTNAME_MISMATCH)/;
const TIMEOUT_NAMES = new Set(["TimeoutError", "AbortError"]);
const MAX_NODES = 16;

function reasonOfNode(node: object): JiraUnreachableReason | null {
  const code = (node as { code?: unknown }).code;
  if (typeof code === "string") {
    const mapped = CODE_REASON[code];
    if (mapped) return mapped;
    if (TLS_CODE.test(code)) return "tls";
  }
  const name = (node as { name?: unknown }).name;
  if (typeof name === "string" && TIMEOUT_NAMES.has(name)) return "timeout";
  return null;
}

export function classifyJiraNetworkError(error: unknown): JiraUnreachableReason {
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
