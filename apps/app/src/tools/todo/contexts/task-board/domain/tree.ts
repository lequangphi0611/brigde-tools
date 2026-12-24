/**
 * Cây của bảng (157, ADR-0063): sticky con nối vào việc gốc qua `parent`. Còn trên bảng: sticky chủ đề chưa xoá; việc chưa xoá trong
 * sticky còn trên bảng; sticky con chưa xoá mà việc gốc còn trên bảng.
 */
interface StickyNode {
  readonly id: number;
  readonly parent: { readonly id: number } | null;
  readonly deletedAt: string | null;
}
interface TaskNode {
  readonly id: number;
  readonly stickyId: number;
  readonly deletedAt: string | null;
}

/** Giữ lại phần còn trên bảng, đúng thứ tự đầu vào. Đi từ sticky chủ đề xuống nên dữ liệu hỏng có vòng không làm nó chạy mãi. */
export function onBoardTree<S extends StickyNode, T extends TaskNode>(stickies: readonly S[], tasks: readonly T[]): { stickies: S[]; tasks: T[] } {
  const childrenOf = new Map<number, S[]>();
  const tasksOf = new Map<number, T[]>();
  const queue: S[] = [];
  for (const sticky of stickies) {
    if (sticky.deletedAt !== null) continue;
    if (sticky.parent === null) queue.push(sticky);
    else childrenOf.set(sticky.parent.id, [...(childrenOf.get(sticky.parent.id) ?? []), sticky]);
  }
  for (const task of tasks) if (task.deletedAt === null) tasksOf.set(task.stickyId, [...(tasksOf.get(task.stickyId) ?? []), task]);
  const liveStickies = new Set<S>();
  const liveTasks = new Set<T>();
  // `queue` dài thêm trong lúc duyệt.
  for (const sticky of queue) {
    liveStickies.add(sticky);
    for (const task of tasksOf.get(sticky.id) ?? []) {
      liveTasks.add(task);
      queue.push(...(childrenOf.get(task.id) ?? []));
    }
  }
  return { stickies: stickies.filter((s) => liveStickies.has(s)), tasks: tasks.filter((t) => liveTasks.has(t)) };
}
