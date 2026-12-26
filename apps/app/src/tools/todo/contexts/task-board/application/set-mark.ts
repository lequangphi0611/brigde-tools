import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import { markDecision, type PrioritySignal } from "../domain/priority-signal.ts";
import type { SignalRepository } from "./signal-repository.port.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";

export type SetSignalResult = { readonly ok: true } | { readonly ok: false; readonly error: "invalid_input" | "task_not_found" | "task_done" };

export interface SetMarkDeps {
  readonly repository: TaskBoardRepository;
  readonly signalRepository: SignalRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Một dấu có mốc: đọc mốc đang có và ghi mốc mới. */
export interface Mark {
  readonly read: (signal: PrioritySignal) => string | null;
  readonly write: (repository: SignalRepository, userId: number, ref: ItemRef, at: string | null) => void;
}

/**
 * Đánh dấu hoặc bỏ một dấu cho một việc của chính người gọi. Lệnh trùng giá trị đang có thì xong, không ghi (giữ mốc cũ). Việc đã xong thì
 * không đổi được: số đo theo tuần đã xong không bị sửa lặng lẽ, và nhãn của việc đã xong đứng yên để bỏ tick thì trở lại.
 */
export function setMark(deps: SetMarkDeps, mark: Mark, userId: number, ref: ItemRef, on: boolean): SetSignalResult {
  const now = deps.clock.now().toISOString();
  const { repository, signalRepository } = deps;
  return deps.unitOfWork.run((): SetSignalResult => {
    const task = repository.findTask(userId, ref.id);
    if (!task) return { ok: false, error: "task_not_found" };
    const signal = signalRepository.find(userId, ref);
    const next = markDecision(signal === null ? null : mark.read(signal), on, now);
    if (!next.changed) return { ok: true };
    if (task.doneAt !== null) return { ok: false, error: "task_done" };
    mark.write(signalRepository, userId, ref, next.at);
    return { ok: true };
  });
}
