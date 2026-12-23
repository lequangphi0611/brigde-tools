import type { Sticky } from "../domain/sticky.ts";
import { orderTasks, type TodoTask } from "../domain/todo-task.ts";

/** Một sticky kèm việc của nó, đã xếp theo thứ tự hiển thị. */
export interface BoardSticky extends Sticky {
  readonly tasks: TodoTask[];
}

export const boardStickyOf = (sticky: Sticky, tasks: readonly TodoTask[]): BoardSticky => ({ ...sticky, tasks: orderTasks(tasks) });
