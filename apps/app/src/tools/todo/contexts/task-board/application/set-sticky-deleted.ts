import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { deletionDecision } from "../domain/deletion.ts";
import { isTopic, stickyLimitReached, stickyNameTaken } from "../domain/sticky.ts";
import { assignMissingSpots } from "./assign-missing-spots.ts";
import { reopenAbove } from "./reopen-above.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetStickyDeletedResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "sticky_not_found" | "sticky_name_taken" | "sticky_limit" | "parent_deleted" | "child_sticky_exists" };

/**
 * Xoá mềm / khôi phục một sticky của chính người gọi (146). Chỉ đánh dấu sticky, không đánh dấu từng việc, nên khôi phục trả đúng những
 * việc đang có. Idempotent; khôi phục thật sự mới xét giới hạn 20 và trùng tên.
 * 157: sticky con không xét hai luật đó mà xét việc gốc còn trên bảng và chưa có sticky con khác; khôi phục mà còn việc chưa xong thì mở
 * lại các việc gốc phía trên. Xoá sticky đã khỏi bảng vì tầng trên bị xoá thì như không tồn tại.
 */
export class SetStickyDeleted {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, stickyId: number, deleted: boolean): SetStickyDeletedResult {
    const now = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetStickyDeletedResult => {
      const sticky = repository.findStickyIncludingDeleted(userId, stickyId);
      if (!sticky) return { ok: false, error: "sticky_not_found" };
      if (deleted && sticky.deletedAt === null && !repository.findSticky(userId, stickyId)) return { ok: false, error: "sticky_not_found" };
      const next = deletionDecision(sticky.deletedAt, deleted, now);
      if (!next.changed) return { ok: true };
      if (!deleted && isTopic(sticky)) {
        const live = repository.listTopicStickies(userId);
        if (stickyLimitReached(live.length)) return { ok: false, error: "sticky_limit" };
        if (stickyNameTaken(sticky.name, live)) return { ok: false, error: "sticky_name_taken" };
      } else if (!deleted && !isTopic(sticky)) {
        if (!repository.findTask(userId, sticky.parent.id)) return { ok: false, error: "parent_deleted" };
        if (repository.childStickyOf(userId, sticky.parent.id)) return { ok: false, error: "child_sticky_exists" };
      }
      repository.setStickyDeletedAt(userId, stickyId, next.deletedAt);
      if (!deleted && !isTopic(sticky) && repository.countOpenTasks(userId, stickyId) > 0) reopenAbove(repository, userId, stickyId);
      if (!deleted) assignMissingSpots(repository, userId);
      return { ok: true };
    });
  }
}
