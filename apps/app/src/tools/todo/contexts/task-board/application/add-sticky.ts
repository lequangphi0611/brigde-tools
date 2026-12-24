import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isClientKey } from "../domain/client-key.ts";
import { parseStickyColor, parseStickyName, stickyLimitReached, stickyNameTaken } from "../domain/sticky.ts";
import { isSpot, type Spot } from "../domain/spot.ts";
import { assignMissingSpots } from "./assign-missing-spots.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type AddStickyResult =
  | { readonly ok: true; readonly sticky: BoardSticky }
  | { readonly ok: false; readonly error: "invalid_input" | "invalid_name" | "invalid_color" | "sticky_name_taken" | "sticky_limit" | "sticky_deleted" };

/**
 * Tạo sticky (145). `clientKey` của người gọi được tìm TRƯỚC trùng tên và giới hạn: gửi lại trả đúng sticky đã tạo;
 * sticky đó đã xoá thì `sticky_deleted`, không tạo và không dựng lại (146). Không log (tên có thể
 * là dữ liệu công ty). `spot` (159): chỗ của sticky mới trên bảng tự do; bảng lưới hay trả sticky đã có thì bỏ qua.
 */
export class AddSticky {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  add(userId: number, command: { readonly name: string; readonly color: number; readonly clientKey: string; readonly spot?: Spot | undefined }): AddStickyResult {
    if (!isClientKey(command.clientKey) || (command.spot && !isSpot(command.spot))) return { ok: false, error: "invalid_input" };
    const name = parseStickyName(command.name);
    if (!name.ok) return { ok: false, error: "invalid_name" };
    const color = parseStickyColor(command.color);
    if (!color.ok) return { ok: false, error: "invalid_color" };
    const createdAt = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): AddStickyResult => {
      const sent = repository.findStickyByClientKey(userId, command.clientKey);
      if (sent) {
        if (sent.deletedAt !== null) return { ok: false, error: "sticky_deleted" };
        return { ok: true, sticky: boardStickyOf(sent, repository.listTasksOfSticky(userId, sent.id)) };
      }
      const existing = repository.listTopicStickies(userId);
      if (stickyLimitReached(existing.length)) return { ok: false, error: "sticky_limit" };
      if (stickyNameTaken(name.name, existing)) return { ok: false, error: "sticky_name_taken" };
      const sticky = repository.createSticky(userId, { name: name.name, color: color.color, clientKey: command.clientKey, createdAt });
      if (command.spot && repository.getLayout(userId) === "free") repository.setStickySpot(userId, sticky.id, command.spot);
      assignMissingSpots(repository, userId);
      return { ok: true, sticky: boardStickyOf(repository.findSticky(userId, sticky.id)!, []) };
    });
  }
}
