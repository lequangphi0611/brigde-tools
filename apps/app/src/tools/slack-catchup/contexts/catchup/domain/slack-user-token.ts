/**
 * User token Slack (145, ADR-0061): chỉ nhận token người dùng (`xoxp-`), không nhận bot token hay token lạ. Tập ký tự bị giới hạn để
 * header không hợp lệ không bao giờ tới `fetch`. Kiểu có nhãn: chỉ `parseSlackUserToken` tạo được.
 */
declare const slackUserTokenBrand: unique symbol;
export type SlackUserToken = string & { readonly [slackUserTokenBrand]: true };

export type SlackUserTokenParse = { readonly ok: true; readonly token: SlackUserToken } | { readonly ok: false; readonly reason: "token_not_user" | "token_invalid" };

export function parseSlackUserToken(raw: string): SlackUserTokenParse {
  const value = raw.trim();
  if (!value.startsWith("xoxp-")) return { ok: false, reason: "token_not_user" };
  if (!/^xoxp-[A-Za-z0-9-]{10,250}$/.test(value)) return { ok: false, reason: "token_invalid" };
  return { ok: true, token: value as SlackUserToken };
}
