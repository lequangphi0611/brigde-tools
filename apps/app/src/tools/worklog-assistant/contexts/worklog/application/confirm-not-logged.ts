import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf } from "../domain/vn-date.ts";
import { draftDateOf } from "../domain/worklog-draft.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";

export interface ConfirmNotLoggedDeps {
  readonly drafts: Pick<DraftRepository, "entriesOfDates" | "setUncertain">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly batchGate: Pick<LogBatchGate, "isRunning">;
}

export interface ConfirmNotLoggedCommand {
  readonly date: string;
  readonly entryIds: readonly number[];
}

export type ConfirmNotLoggedResult = { readonly ok: true; readonly changed: boolean } | { readonly ok: false; readonly error: "invalid_date" | "batch_in_progress" | "draft_changed" };

/**
 * Người dùng đã mở Jira và xác nhận các dòng chưa rõ **chưa** có trên Jira (206 AC-9): bỏ dấu, dòng dùng tiếp như thường. Đã có trên Jira thì họ xoá
 * dòng khỏi nháp. **Tất cả hoặc không**, không tăng phiên bản nháp (như giữ lại dòng, 205). App không tự bỏ dấu này ở đâu khác, trừ khi log xong, hoặc hoàn tác (207) thấy chắc chắn worklog đã rời Jira.
 */
export class ConfirmNotLogged {
  constructor(private readonly deps: ConfirmNotLoggedDeps) {}

  confirm(userId: number, command: ConfirmNotLoggedCommand): ConfirmNotLoggedResult {
    const date = draftDateOf(command.date, vnDateOf(this.deps.clock.now()));
    if (date === null) return { ok: false, error: "invalid_date" };
    return this.deps.unitOfWork.run((): ConfirmNotLoggedResult => {
      if (this.deps.batchGate.isRunning(userId)) return { ok: false, error: "batch_in_progress" };
      const wanted = new Set(command.entryIds);
      const entries = this.deps.drafts.entriesOfDates(userId, [date]).filter((e) => wanted.has(e.id));
      if (entries.length !== wanted.size) return { ok: false, error: "draft_changed" };
      const ids = entries.filter((e) => e.uncertain).map((e) => e.id);
      if (ids.length > 0) this.deps.drafts.setUncertain(userId, ids, false);
      return { ok: true, changed: ids.length > 0 };
    });
  }
}
