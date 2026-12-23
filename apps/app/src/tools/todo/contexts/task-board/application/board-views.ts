import type { Sticky } from "../domain/sticky.ts";
import { MAX_BOARD_DONE_TASKS, orderTasks, type TodoTask } from "../domain/todo-task.ts";

/** Một sticky trên bảng: việc đã xếp theo thứ tự hiển thị, việc đã xong chỉ giữ `MAX_BOARD_DONE_TASKS` gần nhất (146). */
export interface BoardSticky extends Sticky {
  readonly tasks: TodoTask[];
  /** Tổng số việc đã xong còn trên bảng, kể cả việc không nằm trong `tasks`. */
  readonly doneCount: number;
}

export const boardStickyOf = (sticky: Sticky, tasks: readonly TodoTask[]): BoardSticky => {
  const ordered = orderTasks(tasks);
  const open = ordered.filter((t) => t.doneAt === null).length;
  return { ...sticky, doneCount: ordered.length - open, tasks: ordered.slice(0, open + MAX_BOARD_DONE_TASKS) };
};
