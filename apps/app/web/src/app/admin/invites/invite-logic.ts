import type { GrantableToolDto, InviteProjectDto, InviteStatus } from "./api.ts";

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

/** Quyền đã chọn theo tool: `tool → id project`. */
export type Selection = Readonly<Record<string, readonly string[]>>;

/** Thân `POST /api/admin/invites`: chỉ tool có project được chọn. Không có trường vai trò: link không bao giờ cấp admin. */
export function createInviteBody(selection: Selection, expiresInDays: Expiry) {
  const tools = Object.entries(selection)
    .filter(([, projects]) => projects.length > 0)
    .map(([tool, projects]) => ({ tool, projects: [...projects] }));
  return { tools, expiresInDays };
}

/** Nút tạo bật khi có project được chọn và mọi project đã chọn còn trong danh mục của tool đó. */
export function canCreate(selection: Selection, catalog: readonly GrantableToolDto[]): boolean {
  const entries = Object.entries(selection).filter(([, projects]) => projects.length > 0);
  return entries.length > 0 && entries.every(([tool, projects]) => {
    const ids = catalog.find((t) => t.tool === tool)?.projects?.map((p) => p.id) ?? [];
    return projects.every((id) => ids.includes(id));
  });
}

/** Tên tool để hiện: tra từ registry, rơi về id khi không có. */
export const toolDisplayName = (registry: ReadonlyArray<{ readonly id: string; readonly name: string }>, id: string): string =>
  registry.find((t) => t.id === id)?.name ?? id;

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

/** Dòng "số người đã vào" của hàng link (059). */
export const joinedLabel = (n: number): string => (n === 0 ? "Chưa ai vào" : `${n} người đã vào`);
