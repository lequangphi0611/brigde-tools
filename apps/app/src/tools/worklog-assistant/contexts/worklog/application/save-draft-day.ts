import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { addVnDays, vnDateOf, type VnDate } from "../domain/vn-date.ts";
import { draftDateOf, replaceDraftDay, ruleTicketsOf, type DraftEntry, type ManualDraftEntryInput, type ManualDraftIssue } from "../domain/worklog-draft.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import { draftEntryViewOf, type DraftDayView, type IssueUrlOf } from "./draft-views.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import { MAX_BATCH_DAYS } from "./preview-log-batch.ts";

export interface DraftDayDeps {
  readonly drafts: DraftRepository;
  readonly rules: ActiveRuleSetReader;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** 096 D-8: lô log của người này đang chạy → `SaveDraftDay` trả `batch_in_progress`, không ghi. Composition root luôn nối. */
  readonly batchGate?: Pick<LogBatchGate, "isRunning" | "publishedVersion">;
  /** 206: link ticket cho dòng chưa rõ. Composition root luôn nối. */
  readonly issueUrlOf?: IssueUrlOf;
}

export type GetDraftDayResult = ({ readonly ok: true } & DraftDayView) | { readonly ok: false; readonly error: "invalid_date" };

/** Đọc nháp một ngày của chính người gọi (095 D-11 `GET /drafts`): ngày sai dạng hoặc sau hôm nay (giờ VN) → `invalid_date`. */
export class GetDraftDay {
  constructor(private readonly deps: Omit<DraftDayDeps, "rules">) {}

  read(userId: number, rawDate: string): GetDraftDayResult {
    const today = vnDateOf(this.deps.clock.now());
    const date = draftDateOf(rawDate, today);
    if (date === null) return { ok: false, error: "invalid_date" };
    return this.deps.unitOfWork.run(() => {
      const version = this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0;
      const entries = this.viewsOf(this.deps.drafts.entriesOfDates(userId, [date]));
      return { ok: true, date, today, version: this.deps.batchGate?.publishedVersion(userId, date, version) ?? version, entries };
    });
  }

  /** 192 AC-32: các ngày còn nháp trong 31 ngày tới hôm nay (cùng khoảng với "Log đi"), mới nhất trước. Dòng thiếu giờ tính vào `lines`, không vào `minutes`. */
  pending(userId: number): PendingDraftsView {
    const today = vnDateOf(this.deps.clock.now());
    const byDay = new Map<VnDate, { lines: number; minutes: number }>();
    for (const e of this.deps.drafts.entriesBetween(userId, addVnDays(today, 1 - MAX_BATCH_DAYS), today)) {
      const day = byDay.get(e.date) ?? { lines: 0, minutes: 0 };
      byDay.set(e.date, { lines: day.lines + 1, minutes: day.minutes + (e.durationMinutes ?? 0) });
    }
    return { today, days: [...byDay].map(([date, d]) => ({ date, ...d })).sort((a, b) => (a.date < b.date ? 1 : -1)) };
  }

  private viewsOf(entries: readonly DraftEntry[]) {
    return entries.map((e) => draftEntryViewOf(e, this.deps.issueUrlOf));
  }
}

/** Response `GET /drafts/pending`. */
export interface PendingDraftsView {
  readonly today: VnDate;
  readonly days: readonly { readonly date: VnDate; readonly lines: number; readonly minutes: number }[];
}

export interface SaveDraftDayCommand {
  readonly baseVersion: number;
  readonly entries: readonly ManualDraftEntryInput[];
}

export type SaveDraftDayResult =
  | ({ readonly ok: true; readonly changed: boolean } & DraftDayView)
  | { readonly ok: false; readonly error: "invalid_date" }
  | { readonly ok: false; readonly error: "invalid_draft"; readonly issues: readonly ManualDraftIssue[] }
  | { readonly ok: false; readonly error: "version_conflict"; readonly current: { readonly version: number } }
  | { readonly ok: false; readonly error: "batch_in_progress" };

/**
 * Sửa tay cả nháp một ngày (095 D-11 `PUT /drafts/:date`), trong một `UnitOfWork.run`: `baseVersion` khác phiên bản hiện tại →
 * `version_conflict`; kiểm + chuẩn hoá (`replaceDraftDay`, nguồn ticket theo bộ rule đang dùng) → `invalid_draft`; giống hệt → `changed:
 * false`, không tăng phiên bản; khác → ghi, phiên bản + 1. `aiOrigin` không đổi. Không log, không gọi Jira. (096 D-8) Lô log của người
 * này đang chạy → `batch_in_progress`, không ghi.
 */
export class SaveDraftDay {
  constructor(private readonly deps: DraftDayDeps) {}

  save(userId: number, rawDate: string, command: SaveDraftDayCommand): SaveDraftDayResult {
    const now = this.deps.clock.now();
    const today = vnDateOf(now);
    const date = draftDateOf(rawDate, today);
    if (date === null) return { ok: false, error: "invalid_date" };
    const ruleTickets = ruleTicketsOf(this.deps.rules.current(userId));
    return this.deps.unitOfWork.run((): SaveDraftDayResult => {
      if (this.deps.batchGate?.isRunning(userId) === true) return { ok: false, error: "batch_in_progress" };
      const version = this.deps.drafts.versionsOf(userId, [date]).get(date) ?? 0;
      if (command.baseVersion !== version) return { ok: false, error: "version_conflict", current: { version } };
      const current = this.deps.drafts.entriesOfDates(userId, [date]);
      const replaced = replaceDraftDay(date, current, command.entries, ruleTickets);
      if (!replaced.ok) return { ok: false, error: "invalid_draft", issues: replaced.issues };
      if (!replaced.changed) return { ok: true, changed: false, date, today, version, entries: this.viewsOf(current) };
      this.deps.drafts.writeDays(userId, [{ date, version: version + 1, entries: replaced.entries }], now.toISOString());
      return { ok: true, changed: true, date, today, version: version + 1, entries: this.viewsOf(this.deps.drafts.entriesOfDates(userId, [date])) };
    });
  }

  private viewsOf(entries: readonly DraftEntry[]) {
    return entries.map((e) => draftEntryViewOf(e, this.deps.issueUrlOf));
  }
}
