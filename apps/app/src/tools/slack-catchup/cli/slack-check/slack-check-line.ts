import type { SlackCallFailure } from "../../shared/ports/slack-gateway.port.ts";

/** Dòng in của `slack-check` (170 AC-13): chỉ mã, số đếm, thời gian, tên scope đã lọc, số thứ tự channel và tên biến môi trường. */
export const PREFIX = "slack-check";

const TLS_VARS = ["NODE_EXTRA_CA_CERTS", "NODE_USE_SYSTEM_CA"] as const;
const PROXY_VARS = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY"] as const;

function present(env: Readonly<Record<string, string | undefined>>, names: readonly string[]): string {
  const set = names.filter((n) => (env[n] ?? env[n.toLowerCase()] ?? "").trim() !== "");
  return set.length > 0 ? set.join(",") : "none";
}

/** `proxyEnv=… tlsEnv=…`: chỉ tên biến đang đặt, không bao giờ giá trị. */
export function envPart(env: Readonly<Record<string, string | undefined>>): string {
  return `proxyEnv=${present(env, PROXY_VARS)} tlsEnv=${present(env, TLS_VARS)}`;
}

export function failurePart(f: SlackCallFailure): string {
  switch (f.kind) {
    case "slack_error":
      return `slack_error code=${f.code}`;
    case "rate_limited":
      return `rate_limited retryAfterSec=${f.retryAfterSec ?? "none"}`;
    case "http_status":
      return `http_status status=${f.status}`;
    case "unreachable":
      return `unreachable reason=${f.reason}`;
    case "redirected":
    case "bad_response":
      return f.kind;
  }
}

export const yesNo = (b: boolean): string => (b ? "yes" : "no");

export function line(...parts: Array<string | number>): string {
  return `${[PREFIX, ...parts].join(" ")}\n`;
}
