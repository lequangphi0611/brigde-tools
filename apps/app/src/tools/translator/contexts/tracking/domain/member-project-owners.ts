/**
 * Danh sách owner cho phép (118, ADR-0055 QĐ 1): login GitHub (org hoặc user, chung không gian tên) mà member có translator được tự
 * thêm board. Rỗng = member không thêm được board nào (mặc định). Thuần, không I/O.
 */

/** Trần số owner trong danh sách. */
export const MAX_MEMBER_PROJECT_OWNERS = 50;
/** Trần độ dài một login. */
export const MAX_OWNER_LENGTH = 100;
/** Cùng mẫu owner của `parseProjectUrl`. */
const OWNER = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export type NormalizeMemberProjectOwnersResult =
  | { readonly ok: true; readonly owners: readonly string[] }
  /** `index`: vị trí trong mảng đầu vào (tính cả mục rỗng bị bỏ), để web trỏ đúng dòng. */
  | { readonly ok: false; readonly error: "invalid_owner"; readonly index: number }
  | { readonly ok: false; readonly error: "too_many" };

/**
 * Chuẩn hoá danh sách admin nhập: trim từng mục, bỏ mục rỗng, mỗi mục khớp mẫu login và ≤ 100 ký tự, khử trùng không phân biệt hoa
 * thường (giữ cách viết lần đầu, giữ thứ tự), ≤ 50 mục sau khử trùng. Mục sai đầu tiên thắng `too_many`.
 */
export function normalizeMemberProjectOwners(input: readonly string[]): NormalizeMemberProjectOwnersResult {
  const owners: string[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of input.entries()) {
    const owner = raw.trim();
    if (owner === "") continue;
    if (owner.length > MAX_OWNER_LENGTH || !OWNER.test(owner)) return { ok: false, error: "invalid_owner", index };
    const key = owner.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    owners.push(owner);
  }
  if (owners.length > MAX_MEMBER_PROJECT_OWNERS) return { ok: false, error: "too_many" };
  return { ok: true, owners };
}

/** Owner có trong danh sách không (so không phân biệt hoa thường); danh sách rỗng → `false`. */
export function isOwnerAllowed(owners: readonly string[], owner: string): boolean {
  const key = owner.toLowerCase();
  return owners.some((o) => o.toLowerCase() === key);
}
