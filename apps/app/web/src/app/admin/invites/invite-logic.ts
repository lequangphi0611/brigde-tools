import type { InviteProjectDto, InviteStatus } from "./api.ts";

/** Lựa chọn hạn dùng trên UI (spec 058, D-1): số ngày, hoặc `null` = không hạn. */
export const expiryOptions = [1, 7, 30, null] as const;
export type Expiry = (typeof expiryOptions)[number];
export const DEFAULT_EXPIRY: Expiry = 7;

/** Giá trị `value` của `<option>`: số ngày hoặc `"none"`. */
export const expiryValue = (e: Expiry): string => (e === null ? "none" : String(e));

export function parseExpiry(value: string): Expiry {
  for (const e of expiryOptions) if (expiryValue(e) === value) return e;
  return DEFAULT_EXPIRY;
}

export const expiryLabel = (e: Expiry): string => (e === null ? "Không hạn" : `${e} ngày`);

/** Thân `POST /api/admin/invites`. Không có trường vai trò: link không bao giờ cấp admin. */
export function createInviteBody(tool: string, projects: readonly string[], expiresInDays: Expiry) {
  return { tools: [{ tool, projects: [...projects] }], expiresInDays };
}

/** Nút tạo bật khi có project được chọn và chúng còn trong danh mục. */
export function canCreate(selected: readonly string[], catalogProjectIds: readonly string[]): boolean {
  return catalogProjectIds.length > 0 && selected.length > 0 && selected.every((id) => catalogProjectIds.includes(id));
}

export function statusLabel(status: InviteStatus): string {
  return status === "active" ? "Đang mời" : status === "stopped" ? "Đã dừng" : "Hết hạn";
}

/** Chỉ link đang mời có sao chép và dừng. */
export function rowActions(status: InviteStatus): { readonly copy: boolean; readonly stop: boolean } {
  return { copy: status === "active", stop: status === "active" };
}

export function projectLabel(p: InviteProjectDto): string {
  return p.tracked ? (p.title ?? p.ref) : `${p.ref} (đã thôi theo dõi)`;
}
