import type { JiraIdentity } from "../../../shared/ports/jira-gateway.port.ts";

const FIELD_MAX_LENGTH = 255;
/** Ký tự điều khiển (C0/C1) và ký tự định dạng Unicode (Cf: đảo chiều, zero-width) — chặn tên giả. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\p{Cf}]/u;

/** Chuỗi `min`–255 ký tự (theo code point), không ký tự điều khiển/định dạng. Dùng chung cho trường văn bản Jira (089, 090). */
export const isJiraTextField = (v: unknown, min: number): v is string => {
  if (typeof v !== "string") return false;
  const length = [...v].length;
  return length >= min && length <= FIELD_MAX_LENGTH && !CONTROL.test(v);
};

/**
 * Định danh Jira từ các trường của `myself` (089 D-1): `key`, `name` 1–255 ký tự không ký tự điều khiển (sai/vắng → `null`, adapter
 * coi là `not_jira`); `displayName` 1–255 ký tự không ký tự điều khiển, sai/vắng/rỗng → `null`. Giữ nguyên giá trị (không trim, không
 * đổi hoa thường): `key` được so chính xác. Thuần.
 */
export function jiraIdentityOf(raw: { readonly key?: unknown; readonly name?: unknown; readonly displayName?: unknown }): JiraIdentity | null {
  if (!isJiraTextField(raw.key, 1) || !isJiraTextField(raw.name, 1)) return null;
  return { key: raw.key, name: raw.name, displayName: isJiraTextField(raw.displayName, 1) ? raw.displayName : null };
}

/** Quyết định liên kết định danh khi Lưu token (089 D-1). */
export type IdentityLinkDecision = "create" | "keep" | "mismatch" | "linked_elsewhere";

/**
 * Lưu token có được không, xét liên kết (089 D-1; một tài khoản app ↔ một `key` Jira, cả hai chiều):
 * - `existingLinkOfUser`: liên kết hiện có của người lưu (hoặc `null`);
 * - `linkOwnerOfKey`: userId đang giữ `identity.key` (hoặc `null`).
 * Có liên kết: cùng `key` → `keep`, khác → `mismatch`. Chưa có: `key` thuộc người khác → `linked_elsewhere`, còn lại → `create`. Thuần.
 */
export function decideIdentityLink(
  existingLinkOfUser: { readonly jiraKey: string } | null,
  linkOwnerOfKey: number | null,
  identity: JiraIdentity,
): IdentityLinkDecision {
  if (existingLinkOfUser !== null) return existingLinkOfUser.jiraKey === identity.key ? "keep" : "mismatch";
  return linkOwnerOfKey !== null ? "linked_elsewhere" : "create";
}
