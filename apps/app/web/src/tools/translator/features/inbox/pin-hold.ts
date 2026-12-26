/** Dòng đang giữ chỗ: vừa ghim / bỏ ghim trong panel, danh sách chưa xếp lại cho tới khi đóng panel (192). */
export interface HeldPin {
  readonly id: string;
  /** Trước lúc bấm, dòng nằm ở khối "Đã ghim" (vị trí trong khối) hay ở nhóm ngày (`null`). */
  readonly pinnedIndex: number | null;
}

interface HoldRow {
  readonly id: string;
  readonly ghUpdatedAt: string;
}

/** Thêm một dòng cần giữ chỗ; bấm lại cùng issue thì giữ chỗ của lần đầu. */
export function holdPin(held: readonly HeldPin[], id: string, wasPinned: boolean, pinnedIds: readonly string[]): readonly HeldPin[] {
  if (held.some((h) => h.id === id)) return held;
  const at = pinnedIds.indexOf(id);
  return [...held, { id, pinnedIndex: wasPinned ? Math.max(0, at) : null }];
}

/** Đưa dòng đang giữ về khối cũ: nhóm ngày theo `ghUpdatedAt` (mới trước), khối "Đã ghim" theo vị trí cũ. Cờ `pinned` của dòng giữ nguyên. */
export function applyHeldPins<R extends HoldRow>(lists: { readonly issues: readonly R[]; readonly pinned: readonly R[] }, held: readonly HeldPin[]): { issues: readonly R[]; pinned: readonly R[] } {
  const issues = [...lists.issues];
  const pinned = [...lists.pinned];
  for (const h of held) {
    const [from, to] = h.pinnedIndex === null ? [pinned, issues] : [issues, pinned];
    const i = from.findIndex((r) => r.id === h.id);
    if (i < 0) continue;
    const row = from.splice(i, 1)[0]!;
    const older = to.findIndex((r) => r.ghUpdatedAt < row.ghUpdatedAt);
    to.splice(h.pinnedIndex ?? (older < 0 ? to.length : older), 0, row);
  }
  return { issues, pinned };
}
