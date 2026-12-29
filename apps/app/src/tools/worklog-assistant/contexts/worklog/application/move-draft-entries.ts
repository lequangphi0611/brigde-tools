import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { moveDraftEntries } from "../domain/draft-move.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { draftDateOf } from "../domain/worklog-draft.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";

export interface MoveDraftEntriesDeps {
  readonly drafts: DraftRepository;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly batchGate: Pick<LogBatchGate, "isRunning">;
}

export interface MoveDraftEntriesCommand {
  readonly fromDate: string;
  readonly toDate: string;
  readonly entryIds: readonly number[];
}

export type MoveDraftEntriesResult =
  | { readonly ok: true; readonly changed: boolean; readonly changedDates: readonly VnDate[] }
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "batch_in_progress" }
  | { readonly ok: false; readonly error: "draft_changed" }
  | { readonly ok: false; readonly error: "too_many_entries"; readonly date: VnDate; readonly max: number };

/**
 * Người dùng chuyển các dòng nháp của mình sang ngày khác, hoặc chỉ xoá dấu ngày đoán (`toDate` = `fromDate`) (202 D-5), trong một
 * `UnitOfWork.run`. Ngày sai dạng hoặc sau hôm nay (giờ VN) → `invalid_date`. Mỗi ngày đổi tăng phiên bản một lần. Không gọi AI, không gọi Jira.
 */
export class MoveDraftEntries {
  constructor(private readonly deps: MoveDraftEntriesDeps) {}

  move(userId: number, command: MoveDraftEntriesCommand): MoveDraftEntriesResult {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const fromDate = draftDateOf(command.fromDate, today);
    const toDate = draftDateOf(command.toDate, today);
    if (fromDate === null || toDate === null) return { ok: false, error: "invalid_date" };
    return this.deps.unitOfWork.run((): MoveDraftEntriesResult => {
      if (this.deps.batchGate.isRunning(userId)) return { ok: false, error: "batch_in_progress" };
      const result = moveDraftEntries(this.deps.drafts.entriesOfDates(userId, [fromDate, toDate]), { fromDate, toDate, entryIds: command.entryIds });
      if (!result.ok) return result;
      const changedDates = result.days.map((d) => d.date);
      if (changedDates.length === 0) return { ok: true, changed: false, changedDates };
      const versions = this.deps.drafts.versionsOf(userId, changedDates);
      this.deps.drafts.writeDays(
        userId,
        result.days.map((d) => ({ ...d, version: (versions.get(d.date) ?? 0) + 1 })),
        now.toISOString(),
      );
      return { ok: true, changed: true, changedDates };
    });
  }
}
