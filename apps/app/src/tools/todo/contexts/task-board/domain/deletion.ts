/** Xoá mềm (146): quyết `deletedAt` mới. Xoá lặp lại giữ mốc đầu; khôi phục về `null`. `changed: false` thì không cần ghi. */
export function deletionDecision(current: string | null, deleted: boolean, now: string): { readonly changed: boolean; readonly deletedAt: string | null } {
  if (deleted) return current === null ? { changed: true, deletedAt: now } : { changed: false, deletedAt: current };
  return { changed: current !== null, deletedAt: null };
}
