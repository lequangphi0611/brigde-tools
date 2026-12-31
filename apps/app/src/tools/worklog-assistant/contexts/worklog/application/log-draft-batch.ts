import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { parseStartTime } from "../domain/log-batch.ts";
import { checkDraftLine, MAX_BATCH_LINES } from "../domain/log-check.ts";
import { vnDateOf, type VnDate } from "../domain/vn-date.ts";
import type { ActiveRuleSetReader } from "./active-rule-set-reader.port.ts";
import { LOG_BATCH_CALL_TIMEOUT_MS, type DraftBatchWriter, type LogBatchResultDto, type LoggableEntry } from "./draft-batch-writer.ts";
import type { DraftRepository } from "./draft-repository.port.ts";
import type { JiraCredentials } from "./jira-credentials.ts";
import { checkJiraIdentity } from "./jira-identity-check.ts";
import type { JiraCheckDto } from "./jira-issue-check.ts";
import type { LogBatchGate } from "./log-batch-gate.ts";
import { batchDatesOf } from "./preview-log-batch.ts";

/** Thân `POST /log-batch` đã qua kiểm dạng ở HTTP (096 D-12). Kiểm nghiệp vụ ở đây. */
export interface LogDraftBatchCommand {
  readonly days: readonly { readonly date: string; readonly version: number }[];
  readonly entryIds: readonly number[];
  /** 192 AC-30: giờ bắt đầu (`HH:mm`) của từng dòng như hộp xác nhận đã hiện. Có thì phải đủ đúng các dòng của `entryIds`. */
  readonly starts?: readonly { readonly entryId: number; readonly startTime: string }[] | undefined;
}

export type LogDraftBatchResult =
  | { readonly ok: true; readonly result: LogBatchResultDto }
  | { readonly ok: false; readonly error: "invalid_input" | "invalid_date" | "batch_in_progress" | "jira_url_not_set" | "not_connected" }
  | { readonly ok: false; readonly error: "too_many_lines"; readonly max: number }
  | { readonly ok: false; readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly ok: false; readonly error: "draft_changed"; readonly dates: readonly VnDate[] }
  | { readonly ok: false; readonly error: "lines_blocked"; readonly entryIds: readonly number[] }
  | { readonly ok: false; readonly error: "identity_check_failed"; readonly check: JiraCheckDto };

export interface LogDraftBatchDeps {
  readonly credentials: Pick<JiraCredentials, "forUser" | "reportUnauthorized" | "reportIdentity">;
  readonly gateway: Pick<JiraGateway, "whoAmI">;
  readonly drafts: Pick<DraftRepository, "versionsOf" | "entriesOfDates">;
  readonly rules: ActiveRuleSetReader;
  readonly gate: Pick<LogBatchGate, "tryEnter" | "leave">;
  readonly writer: Pick<DraftBatchWriter, "write">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Giờ bắt đầu gửi kèm lô → phút theo dòng; không gửi → `undefined`; thiếu dòng, thừa dòng, trùng hay giờ sai → `null`. */
function startsOf(command: LogDraftBatchCommand): ReadonlyMap<number, number> | undefined | null {
  if (command.starts === undefined) return undefined;
  const out = new Map<number, number>();
  for (const s of command.starts) {
    const start = parseStartTime(s.startTime);
    if (start === null) return null;
    out.set(s.entryId, start);
  }
  return out.size === command.starts.length && out.size === command.entryIds.length && command.entryIds.every((id) => out.has(id)) ? out : null;
}

/**
 * Log một lô dòng nháp lên Jira (096 D-9 `LogDraftBatch`, `POST /log-batch`): (1) kiểm thân; (2) cổng một lô mỗi người; (3) PAT qua
 * `JiraCredentials.forUser`; (4) phiên bản lệch → `draft_changed`, `entryId` lạ → `invalid_input`, dòng bị chặn (kiểm bằng code, không đọc
 * Jira) → `lines_blocked`; (5) `whoAmI` đúng một lần trước lần ghi đầu; (6) ghi tuần tự, mỗi dòng tạo được: xoá dòng nháp + tăng phiên bản
 * ngày (một lần mỗi ngày mỗi lô) + bản ghi đã log trong một `UnitOfWork`; dừng theo `writeFailureOf`, hạn tổng 120 giây (`DraftBatchWriter`); (7)
 * nhả cổng (kể cả ngoại lệ); (8) trả kết quả từng dòng. Dòng đang mang dấu chưa rõ vẫn log tay được khi hộp mở sau lúc có dấu (gửi một dòng là phiên bản ngày tăng): người dùng đã thấy và tự quyết. Signal của
 * request không huỷ lô (lô đã bắt đầu ghi thì chạy tới cùng).
 */
export class LogDraftBatch {
  constructor(private readonly deps: LogDraftBatchDeps) {}

  async log(userId: number, command: LogDraftBatchCommand): Promise<LogDraftBatchResult> {
    const today = vnDateOf(this.deps.clock.now());
    if (command.days.length === 0 || command.entryIds.length === 0) return { ok: false, error: "invalid_input" };
    if (command.days.some((d) => !Number.isSafeInteger(d.version) || d.version < 0)) return { ok: false, error: "invalid_input" };
    if (command.entryIds.some((id) => !Number.isSafeInteger(id) || id <= 0) || new Set(command.entryIds).size !== command.entryIds.length) return { ok: false, error: "invalid_input" };
    const starts = startsOf(command);
    if (starts === null) return { ok: false, error: "invalid_input" };
    const dates = batchDatesOf(command.days.map((d) => d.date), today);
    if (dates === null) return { ok: false, error: "invalid_date" };
    if (command.entryIds.length > MAX_BATCH_LINES) return { ok: false, error: "too_many_lines", max: MAX_BATCH_LINES };
    const sentVersions = new Map(command.days.map((d) => [d.date as VnDate, d.version] as const));

    if (!this.deps.gate.tryEnter(userId)) return { ok: false, error: "batch_in_progress" };
    try {
      return await this.run(userId, today, dates, sentVersions, command.entryIds, starts);
    } finally {
      this.deps.gate.leave(userId);
    }
  }

  private async run(userId: number, today: VnDate, dates: readonly VnDate[], sentVersions: ReadonlyMap<VnDate, number>, entryIds: readonly number[], starts: ReadonlyMap<number, number> | undefined): Promise<LogDraftBatchResult> {
    const credential = this.deps.credentials.forUser(userId);
    if (!credential.ok) return { ok: false, error: credential.reason };

    const ruleSet = this.deps.rules.current(userId);
    const { versions, entries } = this.deps.unitOfWork.run(() => ({ versions: this.deps.drafts.versionsOf(userId, dates), entries: this.deps.drafts.entriesOfDates(userId, dates) }));
    const changed = dates.filter((d) => (versions.get(d) ?? 0) !== sentVersions.get(d));
    if (changed.length > 0) return { ok: false, error: "draft_changed", dates: changed };
    const wanted = new Set(entryIds);
    const chosen = entries.filter((e) => wanted.has(e.id));
    if (chosen.length !== wanted.size) return { ok: false, error: "invalid_input" }; // không lộ dòng của người khác hay ngày khác
    const blocked = chosen.filter((e) => checkDraftLine(e, { today, ruleSet }).blocks.length > 0).map((e) => e.id);
    if (blocked.length > 0) return { ok: false, error: "lines_blocked", entryIds: blocked };

    const identity = await checkJiraIdentity(this.deps, credential, LOG_BATCH_CALL_TIMEOUT_MS); // bước 5: không ghi gì khi lỗi
    if (!identity.ok) return identity;
    // Dòng không bị chặn chắc chắn có ticket, giờ và description.
    const lines = chosen as LoggableEntry[];
    return { ok: true, result: await this.deps.writer.write({ trigger: "manual", credential, identity: identity.identity, lines, dates, versions, ruleSet, starts }) };
  }
}
