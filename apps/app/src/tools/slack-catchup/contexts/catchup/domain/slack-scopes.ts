/**
 * Scope cho phép (170, ADR-0070): đúng năm user scope chỉ đọc của manifest trong vision. Token có scope ngoài danh sách và ngoài
 * danh sách scope nền bị từ chối (nới danh sách là quyết định bảo mật của user).
 */
export const ALLOWED_SLACK_USER_SCOPES = ["channels:read", "groups:read", "channels:history", "groups:history", "users:read"] as const;

/**
 * Scope nền được phép (user đồng ý 2026-12-24): Slack tự thêm vào user token khi app chọn user scope; có hay vắng đều được, không
 * tính là thiếu. `identify`: "View information about a user's identity" (tài liệu Slack, scope legacy thêm ngầm). Thêm mục mới cần
 * user đồng ý.
 */
export const BACKGROUND_SLACK_USER_SCOPES = ["identify"] as const;

export type SlackScopeCheck =
  | { readonly kind: "ok" }
  | { readonly kind: "missing"; readonly missing: readonly string[] }
  | { readonly kind: "extra"; readonly extra: readonly string[] }
  | { readonly kind: "unreadable" };

/** Tên scope đọc từ header của Slack, đã tách và bỏ trùng; `null` = không có header. */
export function slackScopeCheck(granted: readonly string[] | null): SlackScopeCheck {
  if (granted === null) return { kind: "unreadable" };
  const allowed = new Set<string>([...ALLOWED_SLACK_USER_SCOPES, ...BACKGROUND_SLACK_USER_SCOPES]);
  const have = [...new Set(granted)];
  const extra = have.filter((s) => !allowed.has(s));
  if (extra.length > 0) return { kind: "extra", extra };
  const missing = ALLOWED_SLACK_USER_SCOPES.filter((s) => !have.includes(s));
  return missing.length > 0 ? { kind: "missing", missing } : { kind: "ok" };
}

/** Tách giá trị header `x-oauth-scopes` ("a,b, c") thành danh sách; chuỗi rỗng = không scope nào. */
export function parseSlackScopeHeader(value: string | null): readonly string[] | null {
  if (value === null) return null;
  return value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** Tên scope an toàn để in ra màn hình (170 AC-3): chỉ `[a-z0-9:._-]`, dài 1–40; còn lại thành `other`. */
export function printableScope(scope: string): string {
  return /^[a-z0-9:._-]{1,40}$/.test(scope) ? scope : "other";
}
