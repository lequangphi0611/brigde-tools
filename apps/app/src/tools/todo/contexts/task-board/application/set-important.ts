import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import { importantDecision } from "../domain/priority-signal.ts";
import type { SignalRepository } from "./signal-repository.port.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetSignalResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "task_not_found" | "task_done" };

/**
 * Đánh dấu hoặc bỏ Quan trọng cho một việc của chính người gọi (150a). Lệnh trùng giá trị đang có thì xong, không ghi (giữ mốc cũ).
 * Việc đã xong thì không đổi được: số đo theo tuần đã xong không bị sửa lặng lẽ.
 */
export class SetImportant {
  constructor(private readonly deps: { readonly repository: TaskBoardRepository; readonly signalRepository: SignalRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  set(userId: number, ref: ItemRef, important: boolean): SetSignalResult {
    const now = this.deps.clock.now().toISOString();
    const { repository, signalRepository } = this.deps;
    return this.deps.unitOfWork.run((): SetSignalResult => {
      const task = repository.findTask(userId, ref.id);
      if (!task) return { ok: false, error: "task_not_found" };
      const next = importantDecision(signalRepository.find(userId, ref)?.importantAt ?? null, important, now);
      if (!next.changed) return { ok: true };
      if (task.doneAt !== null) return { ok: false, error: "task_done" };
      signalRepository.setImportantAt(userId, ref, next.importantAt);
      return { ok: true };
    });
  }
}
