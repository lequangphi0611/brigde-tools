import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { parseTaskTitle, type TodoTask } from "../domain/todo-task.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type RenameTaskResult = { readonly ok: true; readonly task: TodoTask } | { readonly ok: false; readonly error: "invalid_title" | "task_not_found" };

/** Đổi tên một việc còn trên bảng của chính người gọi (146). Không log (tên việc có thể là dữ liệu công ty). */
export class RenameTask {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  rename(userId: number, taskId: number, rawTitle: string): RenameTaskResult {
    const title = parseTaskTitle(rawTitle);
    if (!title.ok) return { ok: false, error: "invalid_title" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): RenameTaskResult => {
      const task = repository.findTask(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      repository.renameTask(userId, taskId, title.title);
      return { ok: true, task: { ...task, title: title.title } };
    });
  }
}
