import type { Sticky } from "../domain/sticky.ts";
import { MAX_BOARD_DONE_TASKS, orderTasks, type TodoTask } from "../domain/todo-task.ts";

/** Một sticky trên bảng: việc đã xếp theo thứ tự hiển thị, việc đã xong chỉ giữ `MAX_BOARD_DONE_TASKS` gần nhất (146) cộng việc đang ở Hôm nay (147). */
export interface BoardSticky extends Sticky {
  readonly tasks: TodoTask[];
  /** Tổng số việc đã xong còn trên bảng, kể cả việc không nằm trong `tasks`. */
  readonly doneCount: number;
}

/** `todayTaskIds`: việc đang ở Hôm nay; việc đã xong trong đó luôn được giữ. */
export const boardStickyOf = (sticky: Sticky, tasks: readonly TodoTask[], todayTaskIds: ReadonlySet<number> = new Set()): BoardSticky => {
  const ordered = orderTasks(tasks);
  const open = ordered.filter((t) => t.doneAt === null).length;
  return { ...sticky, doneCount: ordered.length - open, tasks: ordered.filter((t, i) => i < open + MAX_BOARD_DONE_TASKS || todayTaskIds.has(t.id)) };
};
