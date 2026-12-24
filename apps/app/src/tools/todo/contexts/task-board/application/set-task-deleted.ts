import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { deletionDecision } from "../domain/deletion.ts";
import { assignMissingSpots } from "./assign-missing-spots.ts";
import { reopenAbove } from "./reopen-above.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetTaskDeletedResult = { readonly ok: true } | { readonly ok: false; readonly error: "task_not_found" | "sticky_deleted" };

/**
 * Xoá mềm / khôi phục một việc của chính người gọi (146). Idempotent. Sticky đã xoá: không khôi phục được việc (`sticky_deleted`);
 * việc chưa xoá riêng nằm trong đó coi như không tồn tại. Khôi phục không xét giới hạn 200, như bỏ tick.
 * 157: "sticky đã xoá" gồm cả sticky khỏi bảng vì tầng trên bị xoá; khôi phục việc chưa xong mở lại các việc gốc phía trên.
 */
export class SetTaskDeleted {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, taskId: number, deleted: boolean): SetTaskDeletedResult {
    const now = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetTaskDeletedResult => {
      const task = repository.findTaskIncludingDeleted(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      if (!repository.findSticky(userId, task.stickyId)) {
        if (!deleted) return { ok: false, error: "sticky_deleted" };
        if (task.deletedAt === null) return { ok: false, error: "task_not_found" };
      }
      const next = deletionDecision(task.deletedAt, deleted, now);
      if (next.changed) {
        repository.setTaskDeletedAt(userId, taskId, next.deletedAt);
        if (!deleted && task.doneAt === null) reopenAbove(repository, userId, task.stickyId);
        if (!deleted) assignMissingSpots(repository, userId);
      }
      return { ok: true };
    });
  }
}
