/**
 * Domain Slack được phép và kiểm workspace của token (170, ADR-0070). Người dùng gõ "tencongty" hoặc "tencongty.slack.com"; host trong
 * `url` của `auth.test` phải đúng bằng `<domain>.slack.com`, không nhận host gần giống. Kết quả lệch chỉ nói dạng host, không nói tên.
 */
declare const allowedDomainBrand: unique symbol;
export type SlackAllowedDomain = string & { readonly [allowedDomainBrand]: true };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function parseSlackAllowedDomain(raw: string): SlackAllowedDomain | null {
  const value = raw.trim().toLowerCase();
  const label = value.endsWith(".slack.com") ? value.slice(0, -".slack.com".length) : value;
  return LABEL.test(label) ? (label as SlackAllowedDomain) : null;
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
  if (parsed.protocol === "https:" && host === `${domain}.slack.com`) return { kind: "match" };
  const hostKind: SlackHostKind = host.endsWith(".enterprise.slack.com") ? "enterprise" : host.endsWith(".slack.com") ? "slack" : "other";
  return { kind: "mismatch", hostKind };
}
