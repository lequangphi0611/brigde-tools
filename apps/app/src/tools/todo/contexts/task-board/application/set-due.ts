import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import { parseDue } from "../domain/priority-signal.ts";
import type { SetSignalResult } from "./set-important.ts";
import type { SignalRepository } from "./signal-repository.port.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

/**
 * Đặt, đổi hoặc bỏ (`null`) hạn của một việc của chính người gọi (150a). Ngày đã qua vẫn nhận. Cùng thứ tự kiểm và cùng luật việc đã
 * xong như `SetImportant`.
 */
export class SetDue {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly signalRepository: SignalRepository; readonly unitOfWork: UnitOfWork }) {}

  set(userId: number, ref: ItemRef, raw: string | null): SetSignalResult {
    const due = raw === null ? null : parseDue(raw);
    if (raw !== null && due === null) return { ok: false, error: "invalid_input" };
    const { repository, signalRepository } = this.deps;
    return this.deps.unitOfWork.run((): SetSignalResult => {
      const task = repository.findTask(userId, ref.id);
      if (!task) return { ok: false, error: "task_not_found" };
      if ((signalRepository.find(userId, ref)?.due ?? null) === due) return { ok: true };
      if (task.doneAt !== null) return { ok: false, error: "task_done" };
      signalRepository.setDue(userId, ref, due);
      return { ok: true };
    });
  }
}
