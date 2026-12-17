/**
 * Tự cấp quyền xem board đã theo dõi (119, ADR-0057 QĐ 1–3): quyết định thuần và giá trị mặc định của cờ "board hạn chế". Không I/O.
 */

/** Board đang theo dõi trùng URL (đủ cho quyết định); `null` = không có board đang theo dõi trùng. */
export interface SelfGrantTarget {
  readonly id: string;
  readonly seq: number;
  readonly restricted: boolean;
}

export type SelfGrantDecision = "already_granted" | "owner_not_allowed" | "not_tracked" | "restricted" | "grantable";

/**
 * Quyết định tự cấp (D-2), theo thứ tự: board đang theo dõi trong phạm vi → `already_granted`; owner không được phép → `owner_not_allowed`
 * (không cho biết board có được theo dõi không); không có board đang theo dõi → `not_tracked`; board hạn chế → `restricted`; còn lại
 * `grantable`. Phạm vi `all` truyền `inScope = true` cho mọi board đang theo dõi và `ownerAllowed = true` (không đọc danh sách owner).
 */
export function selfGrantDecision(input: { readonly tracked: SelfGrantTarget | null; readonly inScope: boolean; readonly ownerAllowed: boolean }): SelfGrantDecision {
  const { tracked, inScope, ownerAllowed } = input;
  if (tracked && inScope) return "already_granted";
  if (!ownerAllowed) return "owner_not_allowed";
  if (!tracked) return "not_tracked";
  return tracked.restricted ? "restricted" : "grantable";
}

/**
 * Đường ghi tạo hoặc theo dõi lại hàng project: `add_all` = admin thêm trong app (phạm vi `all`), `add_only` = member thêm (phạm vi `only`),
 * `config_new` = đồng bộ cấu hình tạo hàng `config` mới. Đồng bộ cấu hình cập nhật/chiếm/theo dõi lại hàng thì giữ cờ đang có.
 */
export type RestrictedOrigin = "add_all" | "add_only" | "config_new";

/** Giá trị mặc định của "board hạn chế" theo đường ghi (D-1, câu 1 = Mở sẵn): chỉ board member thêm hạn chế sẵn (giữ lời 118 QĐ 4). */
export function defaultRestricted(origin: RestrictedOrigin): boolean {
  return origin === "add_only";
}
