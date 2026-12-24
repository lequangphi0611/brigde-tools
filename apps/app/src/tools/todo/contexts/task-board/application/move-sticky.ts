import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isSpot, type Spot } from "../domain/spot.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type MoveStickyResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "sticky_not_found" | "layout_changed" };

/** Dời một sticky còn trên bảng tự do của chính người gọi (159). Chỉ ghi toạ độ sticky đó, lần lưu sau thắng; không đổi `position`. */
export class MoveSticky {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  move(userId: number, stickyId: number, spot: Spot): MoveStickyResult {
    if (!isSpot(spot)) return { ok: false, error: "invalid_input" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): MoveStickyResult => {
      if (!repository.findSticky(userId, stickyId)) return { ok: false, error: "sticky_not_found" };
      if (repository.getLayout(userId) !== "free") return { ok: false, error: "layout_changed" };
      repository.setStickySpot(userId, stickyId, spot);
      return { ok: true };
    });
  }
}
