import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { doneDecision, subtasksOpen, type TodoTask } from "../domain/todo-task.ts";
import { reopenAbove } from "./reopen-above.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetTaskDoneResult = { readonly ok: true; readonly task: TodoTask } | { readonly ok: false; readonly error: "task_not_found" | "subtasks_open" };

/**
 * Tick / bỏ tick một việc của chính người gọi (145). Idempotent. 157: chuyển sang xong khi sticky con còn việc chưa xong thì từ chối;
 * bỏ tick mở lại các việc gốc phía trên.
 */
export class SetTaskDone {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, taskId: number, done: boolean): SetTaskDoneResult {
    const now = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetTaskDoneResult => {
      const task = repository.findTask(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      const next = doneDecision(task.doneAt, done, now);
      if (next.changed) {
        const child = done ? repository.childStickyOf(userId, taskId) : null;
        if (child && subtasksOpen(repository.countOpenTasks(userId, child.id))) return { ok: false, error: "subtasks_open" };
        repository.setTaskDoneAt(userId, taskId, next.doneAt);
        if (!done) reopenAbove(repository, userId, task.stickyId);
      }
      return { ok: true, task: { ...task, doneAt: next.doneAt } };
    });
  }
}
