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

function push<V>(lists: Map<number, V[]>, key: number, value: V): void {
  const list = lists.get(key);
  if (list) list.push(value);
  else lists.set(key, [value]);
}

/** Giữ lại phần còn trên bảng, đúng thứ tự đầu vào. Đi từ sticky chủ đề xuống nên dữ liệu hỏng có vòng không làm nó chạy mãi. */
export function onBoardTree<S extends StickyNode, T extends TaskNode>(stickies: readonly S[], tasks: readonly T[]): { stickies: S[]; tasks: T[] } {
  const childrenOf = new Map<number, S[]>();
  const tasksOf = new Map<number, T[]>();
  const queue: S[] = [];
  for (const sticky of stickies) {
    if (sticky.deletedAt !== null) continue;
    if (sticky.parent === null) queue.push(sticky);
    else push(childrenOf, sticky.parent.id, sticky);
  }
  for (const task of tasks) if (task.deletedAt === null) push(tasksOf, task.stickyId, task);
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

/**
 * Đường từ sticky `stickyId` lên sticky chủ đề: `stickies` gồm nó và các sticky phía trên, `tasks` là các việc gốc (gần trước). Đi theo
 * liên kết, không lọc hàng đã xoá. Thiếu mắt xích → `null`; gặp lại chỗ đã qua (dữ liệu hỏng) → ném.
 */
export function lineageOf<S extends StickyNode, T extends TaskNode>(stickyId: number, findSticky: (id: number) => S | null, findTask: (id: number) => T | null): { stickies: S[]; tasks: T[] } | null {
  const path: { stickies: S[]; tasks: T[] } = { stickies: [], tasks: [] };
  const seen = new Set<number>();
  for (let id = stickyId; ; ) {
    if (seen.has(id)) throw new Error("cây việc có vòng");
    seen.add(id);
    const sticky = findSticky(id);
    if (!sticky) return null;
    path.stickies.push(sticky);
    if (sticky.parent === null) return path;
    const task = findTask(sticky.parent.id);
    if (!task) return null;
    path.tasks.push(task);
    id = task.stickyId;
  }
}

/** Đường đi ngược không qua hàng đã xoá nào, tức sticky đầu đường còn trên bảng. */
export const pathOnBoard = (path: { readonly stickies: readonly StickyNode[]; readonly tasks: readonly TaskNode[] }): boolean =>
  path.stickies.every((s) => s.deletedAt === null) && path.tasks.every((t) => t.deletedAt === null);
