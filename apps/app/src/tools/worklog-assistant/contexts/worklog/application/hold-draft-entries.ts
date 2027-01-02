import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf } from "../domain/vn-date.ts";
import { draftDateOf } from "../domain/worklog-draft.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";

export interface HoldDraftEntriesDeps {
  readonly drafts: Pick<DraftRepository, "entriesOfDates" | "setHeld">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly batchGate: Pick<LogBatchGate, "isRunning">;
}

export interface HoldDraftEntriesCommand {
  readonly date: string;
  readonly entryIds: readonly number[];
  readonly held: boolean;
}

export type HoldDraftEntriesResult = { readonly ok: true; readonly changed: boolean } | { readonly ok: false; readonly error: "invalid_date" | "batch_in_progress" | "draft_changed" };

/**
 * Giữ lại hoặc bỏ giữ các dòng nháp của mình (205 AC-9): dòng đang giữ không được tự log; log tay không xét. **Tất cả hoặc không**: dòng nào không
 * còn ở ngày đó → `draft_changed`. Không tăng phiên bản nháp: nội dung không đổi, và lần tự lưu đang chờ ở tab không được bị từ chối vì việc này. Vì
 * vậy lần tự log (206) phải đọc lại dấu giữ sau khi đã vào cổng, không dựa vào phiên bản.
 */
export class HoldDraftEntries {
  constructor(private readonly deps: HoldDraftEntriesDeps) {}

  hold(userId: number, command: HoldDraftEntriesCommand): HoldDraftEntriesResult {
    const date = draftDateOf(command.date, vnDateOf(this.deps.clock.now()));
    if (date === null) return { ok: false, error: "invalid_date" };
    return this.deps.unitOfWork.run((): HoldDraftEntriesResult => {
      if (this.deps.batchGate.isRunning(userId)) return { ok: false, error: "batch_in_progress" };
      const wanted = new Set(command.entryIds);
      const entries = this.deps.drafts.entriesOfDates(userId, [date]).filter((e) => wanted.has(e.id));
      if (entries.length !== wanted.size) return { ok: false, error: "draft_changed" };
      const ids = entries.filter((e) => e.held !== command.held).map((e) => e.id);
      if (ids.length > 0) this.deps.drafts.setHeld(userId, ids, command.held);
      return { ok: true, changed: ids.length > 0 };
    });
  }
}
