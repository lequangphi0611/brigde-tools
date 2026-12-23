/**
 * Tập assignee quan sát ở lần quét board (105, D-1/D-2, ADR-0050). Hàm thuần. Login so không phân biệt hoa thường
 * (khoá = chữ thường, như ADR-0049).
 */

/** Tập assignee của một issue như lần quét trả: `logins` (tối đa 20, chữ như GitHub trả), `total` = `assignees.totalCount`. */
export interface AssigneeSet {
  readonly logins: readonly string[];
  readonly total: number;
}

/** Khoá so login (chữ thường). */
export const assigneeKeyOf = (login: string): string => login.toLowerCase();

/** Tập bị cắt (`total > logins.length`): không phát hiện "vừa được assign" với tập này. */
export const isTruncatedSet = (set: AssigneeSet): boolean => set.total > set.logins.length;

const keysOf = (set: AssigneeSet): Set<string> => new Set(set.logins.map(assigneeKeyOf));

/** Hai tập như nhau: cùng tập khoá (bỏ thứ tự, bỏ hoa thường) và cùng `total`. */
export function sameAssigneeSet(a: AssigneeSet, b: AssigneeSet): boolean {
  if (a.total !== b.total) return false;
  const ka = keysOf(a);
  const kb = keysOf(b);
  return ka.size === kb.size && [...ka].every((k) => kb.has(k));
}

/**
 * Login được thêm (D-2): login của `next` có khoá không có trong `previous`, giữ chữ như GitHub trả, theo thứ tự `next`.
 * Lần quan sát đầu (`previous = null`) hoặc một trong hai tập bị cắt → rỗng.
 */
export function assigneeChange(previous: AssigneeSet | null, next: AssigneeSet): { readonly added: readonly string[] } {
  if (previous === null || isTruncatedSet(previous) || isTruncatedSet(next)) return { added: [] };
  const before = keysOf(previous);
  const added: string[] = [];
  const seen = new Set<string>();
  for (const login of next.logins) {
    const key = assigneeKeyOf(login);
    if (before.has(key) || seen.has(key)) continue;
    seen.add(key);
    added.push(login);
  }
  return { added };
}

/** Login bị bỏ: login của `previous` có khoá không còn trong `next`; rỗng khi một trong hai tập bị cắt. */
export function removedAssignees(previous: AssigneeSet, next: AssigneeSet): readonly string[] {
  if (isTruncatedSet(previous) || isTruncatedSet(next)) return [];
  const after = keysOf(next);
  return previous.logins.filter((login) => !after.has(assigneeKeyOf(login)));
}

/**
 * Assignee hiện tại của issue (D-1): tập quan sát bằng lần quét nếu có, không thì `issue.assignees` của pha chi tiết
 * (issue chưa từng được quét, vd mở bằng URL), không thì rỗng.
 */
export function currentAssignees(observed: AssigneeSet | null | undefined, detailed: readonly string[] | null | undefined): readonly string[] {
  if (observed) return observed.logins;
  return detailed ?? [];
}

/**
 * Người được assign đã biết (134, Backlog): tập quan sát bằng lần quét nếu có, không thì `issue.assignees` của pha chi tiết nếu là
 * mảng, không thì `null` (không biết: issue chỉ có mốc chưa từng được quét với assignee).
 */
export function knownAssignees(observed: AssigneeSet | null | undefined, detailed: readonly string[] | null | undefined): readonly string[] | null {
  if (observed) return observed.logins;
  return detailed ?? null;
}

/**
 * "Chưa assign ai" (134): người được assign đã biết và rỗng. Tập quan sát thì cần `total = 0` (tập bị cắt chắc chắn có người);
 * không biết → `false` (không lọt vào lọc "Chưa assign ai" hay "Việc có thể nhận").
 */
export function isUnassigned(observed: AssigneeSet | null | undefined, detailed: readonly string[] | null | undefined): boolean {
  if (observed) return observed.total === 0 && observed.logins.length === 0;
  return detailed !== null && detailed !== undefined && detailed.length === 0;
}
