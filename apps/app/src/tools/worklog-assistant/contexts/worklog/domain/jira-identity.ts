import type { JiraFlavor, JiraIdentity } from "../../../shared/ports/jira-gateway.port.ts";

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

const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/;

/** `accountId` của Jira Cloud (102 D-6): `^[A-Za-z0-9:_-]{1,128}$` (vd `712020:3f1c…`). Định danh không đổi của người dùng Cloud. */
export const isJiraAccountId = (v: unknown): v is string => typeof v === "string" && ACCOUNT_ID.test(v);

/**
 * Định danh Jira Cloud từ các trường của `myself` (102 D-6): `accountId` qua `isJiraAccountId` (sai/vắng → `null`, adapter coi là
 * `not_jira`); chuẩn hoá về `JiraIdentity` có sẵn với `key = name = accountId` (mọi chỗ so tác giả đi nhánh `key` trước; `jira_name` NOT NULL);
 * `displayName` như `jiraIdentityOf`. `accountId` không bao giờ tới trình duyệt hay log. Thuần.
 */
export function cloudIdentityOf(raw: { readonly accountId?: unknown; readonly displayName?: unknown }): JiraIdentity | null {
  if (!isJiraAccountId(raw.accountId)) return null;
  return { key: raw.accountId, name: raw.accountId, displayName: isJiraTextField(raw.displayName, 1) ? raw.displayName : null };
}

/** Quyết định liên kết định danh khi Lưu token (089 D-1; 102 D-6 thêm `relink`). */
export type IdentityLinkDecision = "create" | "keep" | "mismatch" | "linked_elsewhere" | "relink";

/**
 * Lưu token có được không, xét liên kết (089 D-1; một tài khoản app ↔ một `key` Jira, cả hai chiều, **trong cùng loại Jira**):
 * - `existingLinkOfUser`: liên kết hiện có của người lưu (hoặc `null`); `flavor` vắng = `server` (liên kết có từ 089);
 * - `linkOwnerOfKey`: userId đang giữ `identity.key` (hoặc `null`);
 * - `flavor`: loại Jira của token vừa kiểm (= loại hiện tại); vắng = `server`.
 * Có liên kết **cùng loại**: cùng `key` → `keep`, khác → `mismatch` (089). Có liên kết **khác loại** (102 D-6): `key` mới là của chính liên
 * kết đó hoặc chưa ai giữ → `relink` (người gọi thay key/tên/loại, giữ `linkedAt`), thuộc người khác → `linked_elsewhere`. Chưa có: `key`
 * thuộc người khác → `linked_elsewhere`, còn lại → `create`. Thuần.
 */
export function decideIdentityLink(
  existingLinkOfUser: { readonly jiraKey: string; readonly flavor?: JiraFlavor } | null,
  linkOwnerOfKey: number | null,
  identity: JiraIdentity,
  flavor: JiraFlavor = "server",
): IdentityLinkDecision {
  if (existingLinkOfUser !== null) {
    if ((existingLinkOfUser.flavor ?? "server") === flavor) return existingLinkOfUser.jiraKey === identity.key ? "keep" : "mismatch";
    if (existingLinkOfUser.jiraKey === identity.key) return "relink"; // key duy nhất: người giữ chính là người lưu
    return linkOwnerOfKey !== null ? "linked_elsewhere" : "relink";
  }
  return linkOwnerOfKey !== null ? "linked_elsewhere" : "create";
}
