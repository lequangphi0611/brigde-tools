import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type PlaceStickyResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "sticky_not_found" | "place_changed" };

/** Đặt chỗ một sticky trên bảng của chính người gọi (146): ngay trước sticky mốc `beforeId`, `null` = cuối. */
export class PlaceSticky {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  place(userId: number, stickyId: number, beforeId: number | null): PlaceStickyResult {
    if (beforeId === stickyId) return { ok: false, error: "invalid_input" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): PlaceStickyResult => {
      if (!repository.findSticky(userId, stickyId)) return { ok: false, error: "sticky_not_found" };
      if (beforeId !== null && !repository.findSticky(userId, beforeId)) return { ok: false, error: "place_changed" };
      repository.placeSticky(userId, stickyId, beforeId);
      return { ok: true };
    });
  }
}
