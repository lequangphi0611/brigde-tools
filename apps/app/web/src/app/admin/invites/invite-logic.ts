import type { GrantableToolDto, InviteDto, InviteProjectDto, InviteStatus } from "./api.ts";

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

/**
 * Quyền đã chọn theo tool: tool `scope: "project"` → id project đã chọn; tool `scope: "none"` (088) → `true` khi được chọn.
 * Vắng khoá = không chọn.
 */
export type SelectionValue = readonly string[] | true;
export type Selection = Readonly<Record<string, SelectionValue>>;

/** Một quyền trong thân gửi server: tool theo project kèm `projects`, tool không theo project chỉ `{ tool }`. */
export type GrantBody = { readonly tool: string; readonly projects: string[] } | { readonly tool: string };

/** Quyền được chọn theo thứ tự lựa chọn: `true` → `{ tool }`; project → `{ tool, projects }`; bỏ tool không chọn gì. */
export function selectedGrants(selection: Selection): GrantBody[] {
  return Object.entries(selection).flatMap(([tool, v]): GrantBody[] => (v === true ? [{ tool }] : v.length > 0 ? [{ tool, projects: [...v] }] : []));
}

/** Thân `POST /api/admin/invites`. Không có trường vai trò: link không bao giờ cấp admin. */
export function createInviteBody(selection: Selection, expiresInDays: Expiry) {
  return { tools: selectedGrants(selection), expiresInDays };
}

/**
 * Nút tạo bật khi có ít nhất một tool được chọn (project của tool theo project, hoặc tool không theo project)
 * và mọi lựa chọn khớp danh mục: project còn trong danh mục của đúng tool, tool `true` có `scope: "none"`.
 */
export function canCreate(selection: Selection, catalog: readonly GrantableToolDto[]): boolean {
  const entries = Object.entries(selection).filter(([, v]) => v === true || v.length > 0);
  return entries.length > 0 && entries.every(([tool, v]) => {
    const entry = catalog.find((t) => t.tool === tool);
    if (entry === undefined) return false;
    if (v === true) return entry.scope === "none";
    if (entry.scope !== "project") return false;
    const ids = entry.projects?.map((p) => p.id) ?? [];
    return v.every((id) => ids.includes(id));
  });
}

/** Một dòng quyền của hàng link: "Tên tool · project, …"; tool không có project (088) chỉ in tên tool. */
export function grantLine(grant: InviteDto["tools"][number], toolName: (id: string) => string): string {
  const projects = grant.projects ?? [];
  return projects.length === 0 ? toolName(grant.tool) : `${toolName(grant.tool)} · ${projects.map(projectLabel).join(", ")}`;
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
