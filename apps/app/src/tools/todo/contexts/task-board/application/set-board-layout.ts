import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isSpot, type Spot } from "../domain/spot.ts";
import { assignMissingSpots } from "./assign-missing-spots.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type BoardLayoutCommand =
  | { readonly layout: "grid" }
  | { readonly layout: "free"; readonly spots?: ReadonlyArray<{ readonly stickyId: number; readonly spot: Spot }> | undefined };

export type SetBoardLayoutResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "sticky_not_found" | "layout_changed" };

/**
 * Đổi kiểu bảng của chính người gọi (159). `grid` và `free` không kèm `spots` giữ mọi toạ độ, gửi lại được. Kèm `spots` là chuyển từ
 * lưới sang tự do: bảng đã tự do thì `layout_changed`; nhận cả sticky đã xoá; một sticky không phải của người gọi thì không ghi gì.
 */
export class SetBoardLayout {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  set(userId: number, command: BoardLayoutCommand): SetBoardLayoutResult {
    const spots = command.layout === "free" ? command.spots : undefined;
    if (spots && (new Set(spots.map((s) => s.stickyId)).size !== spots.length || !spots.every((s) => isSpot(s.spot)))) return { ok: false, error: "invalid_input" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): SetBoardLayoutResult => {
      if (spots) {
        if (repository.getLayout(userId) === "free") return { ok: false, error: "layout_changed" };
        if (!spots.every((s) => repository.findStickyIncludingDeleted(userId, s.stickyId))) return { ok: false, error: "sticky_not_found" };
        for (const { stickyId, spot } of spots) repository.setStickySpot(userId, stickyId, spot);
      }
      repository.setLayout(userId, command.layout);
      assignMissingSpots(repository, userId);
      return { ok: true };
    });
  }
}
