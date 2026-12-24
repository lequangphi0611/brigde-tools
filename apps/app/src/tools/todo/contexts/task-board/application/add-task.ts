import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isClientKey } from "../domain/client-key.ts";
import { openTaskLimitReached, parseTaskTitle, type TodoTask } from "../domain/todo-task.ts";
import { reopenAbove } from "./reopen-above.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type AddTaskResult =
  | { readonly ok: true; readonly task: TodoTask }
  | { readonly ok: false; readonly error: "invalid_input" | "invalid_title" | "sticky_not_found" | "task_limit" | "task_deleted" };

/**
 * Ghi một việc vào sticky của chính người gọi (145). `clientKey` được tìm TRƯỚC khi kiểm sticky và giới hạn: gửi lại trả đúng việc đã tạo;
 * việc đó đã xoá, hay sticky HIỆN TẠI của nó đã xoá, thì `task_deleted`, không tạo và không dựng lại (146). Không log (tên việc có thể là dữ liệu công ty).
 */
export class AddTask {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  add(userId: number, stickyId: number, command: { readonly title: string; readonly clientKey: string }): AddTaskResult {
    if (!isClientKey(command.clientKey)) return { ok: false, error: "invalid_input" };
    const title = parseTaskTitle(command.title);
    if (!title.ok) return { ok: false, error: "invalid_title" };
    const createdAt = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): AddTaskResult => {
      const sent = repository.findTaskByClientKey(userId, command.clientKey);
      if (sent) {
        const gone = sent.deletedAt !== null || !repository.findSticky(userId, sent.stickyId);
        return gone ? { ok: false, error: "task_deleted" } : { ok: true, task: sent };
      }
      if (!repository.findSticky(userId, stickyId)) return { ok: false, error: "sticky_not_found" };
      if (openTaskLimitReached(repository.countOpenTasks(userId, stickyId))) return { ok: false, error: "task_limit" };
      const task = repository.createTask(userId, stickyId, { title: title.title, clientKey: command.clientKey, createdAt });
      reopenAbove(repository, userId, stickyId);
      return { ok: true, task };
    });
  }
}
