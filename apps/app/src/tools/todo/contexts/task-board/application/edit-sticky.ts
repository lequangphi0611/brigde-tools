import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { isTopic, parseStickyColor, parseStickyName, stickyNameTaken } from "../domain/sticky.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type EditStickyResult =
  | { readonly ok: true; readonly sticky: BoardSticky }
  | { readonly ok: false; readonly error: "invalid_name" | "invalid_color" | "sticky_not_found" | "sticky_name_taken" | "not_topic" };

/** Đổi tên, màu một sticky chủ đề còn trên bảng của chính người gọi (146). Không log (tên có thể là dữ liệu công ty). */
export class EditSticky {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork }) {}

  edit(userId: number, stickyId: number, command: { readonly name: string; readonly color: number }): EditStickyResult {
    const name = parseStickyName(command.name);
    if (!name.ok) return { ok: false, error: "invalid_name" };
    const color = parseStickyColor(command.color);
    if (!color.ok) return { ok: false, error: "invalid_color" };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): EditStickyResult => {
      const sticky = repository.findSticky(userId, stickyId);
      if (!sticky) return { ok: false, error: "sticky_not_found" };
      if (!isTopic(sticky)) return { ok: false, error: "not_topic" };
      if (stickyNameTaken(name.name, repository.listStickies(userId).filter(isTopic), stickyId)) return { ok: false, error: "sticky_name_taken" };
      const next = { name: name.name, color: color.color };
      repository.updateSticky(userId, stickyId, next);
      return { ok: true, sticky: boardStickyOf({ ...sticky, ...next }, repository.listTasksOfSticky(userId, stickyId)) };
    });
  }
}
