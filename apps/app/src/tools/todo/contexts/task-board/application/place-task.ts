import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { openTaskLimitReached } from "../domain/todo-task.ts";
import { reopenAbove } from "./reopen-above.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type PlaceTaskResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "invalid_input" | "task_not_found" | "sticky_not_found" | "own_branch" | "place_changed" | "task_limit" };

/**
 * Đặt chỗ một việc (146): vào sticky `stickyId`, ngay trước việc mốc `beforeId`, `null` = cuối. Lệnh nói đích nên gửi lại cho cùng thứ tự.
 * Mốc là việc bất kỳ còn trên bảng của sticky đích (kể cả đã xong). Giới hạn 200 chỉ xét khi việc chưa xong sang sticky khác.
 * 157: không chuyển được vào nhánh của chính nó; việc chưa xong tới nơi mới mở lại các việc gốc phía trên.
 */
export class PlaceTask {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  place(userId: number, taskId: number, stickyId: number, beforeId: number | null): PlaceTaskResult {
    if (beforeId === taskId) return { ok: false, error: "invalid_input" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): PlaceTaskResult => {
      const task = repository.findTask(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      if (!repository.findSticky(userId, stickyId)) return { ok: false, error: "sticky_not_found" };
      if (repository.listAncestorTasks(userId, stickyId).some((t) => t.id === taskId)) return { ok: false, error: "own_branch" };
      if (beforeId !== null && repository.findTask(userId, beforeId)?.stickyId !== stickyId) return { ok: false, error: "place_changed" };
      if (task.stickyId !== stickyId && task.doneAt === null && openTaskLimitReached(repository.countOpenTasks(userId, stickyId))) {
        return { ok: false, error: "task_limit" };
      }
      repository.placeTask(userId, taskId, stickyId, beforeId);
      if (task.doneAt === null) reopenAbove(repository, userId, stickyId);
      return { ok: true };
    });
  }
}
