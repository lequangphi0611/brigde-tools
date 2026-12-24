import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { deletionDecision } from "../domain/deletion.ts";
import { isTopic, stickyLimitReached, stickyNameTaken } from "../domain/sticky.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetStickyDeletedResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "sticky_not_found" | "sticky_name_taken" | "sticky_limit" };

/**
 * Xoá mềm / khôi phục một sticky của chính người gọi (146). Chỉ đánh dấu sticky, không đánh dấu từng việc, nên khôi phục trả đúng những
 * việc đang có. Idempotent; khôi phục thật sự mới xét giới hạn 20 và trùng tên.
 */
export class SetStickyDeleted {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, stickyId: number, deleted: boolean): SetStickyDeletedResult {
    const now = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetStickyDeletedResult => {
      const sticky = repository.findStickyIncludingDeleted(userId, stickyId);
      if (!sticky) return { ok: false, error: "sticky_not_found" };
      const next = deletionDecision(sticky.deletedAt, deleted, now);
      if (!next.changed) return { ok: true };
      if (!deleted && isTopic(sticky)) {
        const live = repository.listStickies(userId).filter(isTopic);
        if (stickyLimitReached(live.length)) return { ok: false, error: "sticky_limit" };
        if (stickyNameTaken(sticky.name, live)) return { ok: false, error: "sticky_name_taken" };
      }
      repository.setStickyDeletedAt(userId, stickyId, next.deletedAt);
      return { ok: true };
    });
  }
}
