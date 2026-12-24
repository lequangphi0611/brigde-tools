import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { byPosition } from "../domain/position.ts";
import { boardStickyOf, type BoardSticky } from "./board-views.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type OpenChildStickyResult = { readonly ok: true; readonly sticky: BoardSticky } | { readonly ok: false; readonly error: "task_not_found" | "task_done" };

/**
 * Mở một việc còn trên bảng của chính người gọi thành sticky con (157). Idempotent theo việc: đang có sticky con thì trả đúng nó, kể cả
 * khi việc đã xong. Sticky con mới đứng ngay trước sticky chủ đề đầu tiên nằm sau sticky chứa việc; không có thì cuối bảng.
 */
export class OpenChildSticky {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  open(userId: number, taskId: number): OpenChildStickyResult {
    const createdAt = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): OpenChildStickyResult => {
      const task = repository.findTask(userId, taskId);
      if (!task) return { ok: false, error: "task_not_found" };
      const existing = repository.childStickyOf(userId, taskId);
      if (existing) return { ok: true, sticky: boardStickyOf(existing, repository.listTasksOfSticky(userId, existing.id)) };
      if (task.doneAt !== null) return { ok: false, error: "task_done" };
      const containing = repository.findSticky(userId, task.stickyId)!;
      const before = repository.listTopicStickies(userId).find((s) => byPosition(s, containing) > 0);
      const { id } = repository.createChildSticky(userId, taskId, createdAt);
      if (before) repository.placeSticky(userId, id, before.id);
      return { ok: true, sticky: boardStickyOf(repository.findSticky(userId, id)!, []) };
    });
  }
}
