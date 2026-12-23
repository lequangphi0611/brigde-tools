import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { doneDecision, type TodoTask } from "../domain/todo-task.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetTaskDoneResult = { readonly ok: true; readonly task: TodoTask } | { readonly ok: false; readonly error: "task_not_found" };

/** Tick / bỏ tick một việc của chính người gọi (145). Idempotent. */
export class SetTaskDone {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, taskId: number, done: boolean): SetTaskDoneResult {
    const now = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetTaskDoneResult => {
      const task = repository.findTask(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      const next = doneDecision(task.doneAt, done, now);
      if (next.changed) repository.setTaskDoneAt(userId, taskId, next.doneAt);
      return { ok: true, task: { ...task, doneAt: next.doneAt } };
    });
  }
}
