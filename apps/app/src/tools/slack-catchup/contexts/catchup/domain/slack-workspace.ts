/**
 * Domain Slack được phép và kiểm workspace của token (170, ADR-0070). Người dùng gõ "tencongty", "tencongty.slack.com" hoặc
 * (bổ sung 2026-12-24) "tencongty.enterprise.slack.com"; giá trị lưu là host đầy đủ. Host trong `url` của `auth.test` phải đúng bằng
 * host đó, không nhận host gần giống. Kết quả lệch chỉ nói dạng host, không nói tên.
 */
declare const allowedDomainBrand: unique symbol;
/** Host đầy đủ đã kiểm dạng: `<tên>.slack.com` hoặc `<tên>.enterprise.slack.com`. */
export type SlackAllowedDomain = string & { readonly [allowedDomainBrand]: true };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SLACK_SUFFIX = ".slack.com";
const ENTERPRISE_SUFFIX = ".enterprise.slack.com";

export function parseSlackAllowedDomain(raw: string): SlackAllowedDomain | null {
  const value = raw.trim().toLowerCase();
  const suffix = value.endsWith(ENTERPRISE_SUFFIX) ? ENTERPRISE_SUFFIX : SLACK_SUFFIX;
  const label = value.endsWith(suffix) ? value.slice(0, -suffix.length) : value;
  return LABEL.test(label) ? (`${label}${suffix}` as SlackAllowedDomain) : null;
}

export type SlackHostKind = "slack" | "enterprise" | "other";

export type SlackWorkspaceMatch =
  | { readonly kind: "match" }
  | { readonly kind: "mismatch"; readonly hostKind: SlackHostKind }
  | { readonly kind: "unreadable" };

export function slackWorkspaceMatch(url: string | null, domain: SlackAllowedDomain): SlackWorkspaceMatch {
  if (url === null) return { kind: "unreadable" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "unreadable" };
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol === "https:" && host === domain) return { kind: "match" };
  const hostKind: SlackHostKind = host.endsWith(".enterprise.slack.com") ? "enterprise" : host.endsWith(".slack.com") ? "slack" : "other";
  return { kind: "mismatch", hostKind };
}

/**
 * Host trong `url` của `auth.test` để chính người chạy xem khi lệch workspace (cờ `--show-host`, user đồng ý 2026-12-24). Chỉ dùng khi
 * người chạy tự bật cờ; mặc định không in domain. Chỉ trả host gồm chữ thường, số, dấu chấm, gạch nối (không ký tự điều khiển).
 */
export function slackHostForDisplay(url: string | null): string | null {
  if (url === null) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return /^[a-z0-9.-]{1,253}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}
