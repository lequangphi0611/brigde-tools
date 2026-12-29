import type { RowField } from "./board-logic.ts";
import { copyFlavorOf, type JiraFlavor } from "../../shared/jira-flavor.ts";
import { addDays, dayLabel, formatWorklogDuration } from "../day/index.ts";
import type {
  BatchFailure,
  BatchOutcome,
  ChatMessageDto,
  DuplicateDto,
  DuplicateSource,
  JiraCheckDto,
  LogBatchPayload,
  LogBatchPreviewDto,
  LogBatchResultDto,
  LogBatchStopped,
  LogBlock,
  LogLineResultDto,
  LogLineStatus,
  LogVerifyWarning,
  LogWarning,
  PreviewFailure,
  PreviewRead,
} from "./api.ts";
import { copy } from "./chat-copy.ts";
import { relativeDayOf, type RelativeDay } from "./move-day-logic.ts";

/**
 * Logic thuần của hộp xác nhận và kết quả log lên Jira (096 D-13, UI-1…UI-5). Preview là dữ liệu server (query tắt vì mỗi lần là một lần
 * đọc Jira); ô chọn ngày là trạng thái UI: tóm tắt, ticket, dòng và nút xác nhận tính lại ở đây theo ngày đang chọn, không gọi lại server.
 */

/** Trần dòng sẽ log của một lô (server `MAX_BATCH_LINES`, D-4). */
export const MAX_BATCH_LINES = 30;
/** "Log đi" trong chat mở hộp cho 31 ngày tới hôm nay của server (D-13, Câu hỏi 8). */
export const LOG_REQUEST_DAYS = 31;

const t = copy.logBatch;
const minutesText = (minutes: number): string => formatWorklogDuration(minutes * 60);

/** `n` ngày tới `today` (gồm `today`), tăng dần. */
export function lastDays(today: string, n: number = LOG_REQUEST_DAYS): string[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

/** Lượt chat vừa nhận có tin AI `log_request` → mở hộp (chỉ từ response của lượt; tải lại trang không mở). */
export function opensLogDialog(messages: readonly ChatMessageDto[]): boolean {
  return messages.some((m) => m.role === "assistant" && m.kind === "log_request");
}

export type BoardLogHint = "draft_dirty" | "chat_pending";

export interface BoardLogView {
  readonly enabled: boolean;
  /** Câu nhắc dưới hàng tiêu đề khối Nháp khi nút vô hiệu; nháp trống và không có thay đổi thì không câu (UI-5 làm rõ 14, 144). */
  readonly hint: BoardLogHint | null;
}

/** Nút "Log ngày này lên Jira": vô hiệu khi nháp đã lưu của ngày không có dòng, bảng bẩn, đang chờ lượt chat. */
export function boardLogView(input: { readonly savedEntries: number; readonly dirty: boolean; readonly chatPending: boolean }): BoardLogView {
  if (input.dirty) return { enabled: false, hint: "draft_dirty" };
  if (input.savedEntries === 0) return { enabled: false, hint: null };
  if (input.chatPending) return { enabled: false, hint: "chat_pending" };
  return { enabled: true, hint: null };
}

/** Lựa chọn ngày của hộp: ngày vắng mặt = đang chọn (ngày mới sau khi kiểm lại mặc định chọn, ngày cũ giữ lựa chọn). */
export type DaySelection = Readonly<Record<string, boolean>>;
export const isSelected = (selection: DaySelection, date: string): boolean => selection[date] ?? true;

export type EmptyReason = "no_draft" | "all_blocked" | "none_selected";

export interface CodeView<C extends string> {
  readonly code: C;
  readonly label: string;
}

export interface LogLineView {
  readonly entryId: number;
  readonly ticket: string;
  readonly duration: string;
  /** Giờ bắt đầu sẽ ghi; dòng bị chặn thì không có. */
  readonly startTime: string | null;
  readonly description: string;
  readonly blocked: boolean;
  readonly blocks: ReadonlyArray<CodeView<LogBlock>>;
  /** Ô cần sửa của dòng bị chặn (192 "Sửa dòng này"); `null` = dòng không bị chặn. */
  readonly editField: RowField | null;
  readonly warnings: ReadonlyArray<CodeView<LogWarning>>;
  /** 097 UI-1: một dòng chi tiết mỗi worklog đã có mà dòng có thể trùng (≤ 3, thứ tự server). */
  readonly duplicates: readonly DuplicateView[];
  /** 203: ngày của dòng do tool tự để (thông tin, không phải cảnh báo). */
  readonly guessed: boolean;
}

/** Dòng chi tiết worklog đã có (097 UI-1, UI-5): `match` nối bằng một dấu cách theo thứ tự server. */
export interface DuplicateView {
  readonly worklogId: string;
  readonly source: DuplicateSource;
  readonly match: string;
  readonly text: string;
}

/** Câu chi tiết của một worklog đã có (097 UI-4): giờ qua `formatWorklogDuration`. */
export function duplicateView(d: DuplicateDto): DuplicateView {
  return {
    worklogId: d.worklogId,
    source: d.source,
    match: d.match.join(" "),
    text: t.duplicate.detail(d.startTime, formatWorklogDuration(d.timeSpentSeconds), d.source, d.match.includes("description")),
  };
}

export interface LogDayView {
  readonly date: string;
  readonly label: string;
  readonly selected: boolean;
  readonly loggableLines: number;
  readonly loggableMinutes: number;
  readonly stats: string;
  readonly relative: RelativeDay | null;
  /** 203: mọi dòng của ngày (kể cả bị chặn) và số dòng ngày đoán. */
  readonly entryIds: readonly number[];
  readonly guessed: number;
  /** 203: nút một bấm chỉ ở thẻ hôm nay, ẩn khi có dòng đang cảnh báo trùng. */
  readonly canMoveToYesterday: boolean;
}

export interface LogTicketView {
  readonly ticket: string;
  /** `null` = Jira không trả summary ("—", muted). */
  readonly summary: string | null;
  readonly lines: number;
  readonly minutes: number;
  readonly duration: string;
}

export interface LogGroupView {
  readonly date: string;
  readonly label: string;
  readonly listLabel: string;
  readonly lines: readonly LogLineView[];
}

export interface SelectionView {
  readonly summary: { readonly loggable: number; readonly blocked: number; readonly text: string; readonly sub: string };
  /** 097 UI-2: k = dòng sẽ log của ngày đang chọn mang `possible_duplicate`; `text` = `null` khi k = 0. */
  readonly duplicates: { readonly count: number; readonly text: string | null };
  /** 097 UI-2: không kiểm được log trùng (theo `duplicateCheck`, không theo ngày đang chọn). */
  readonly duplicateUnavailable: string | null;
  readonly days: readonly LogDayView[];
  readonly tickets: readonly LogTicketView[];
  readonly groups: readonly LogGroupView[];
  readonly confirmLabel: string;
  /** N trong [1, 30] (chưa xét đang log). */
  readonly canConfirm: boolean;
  readonly empty: EmptyReason | null;
  readonly overLimit: boolean;
  /** Thân `POST /log-batch` theo ngày đang chọn; `null` khi không xác nhận được. */
  readonly payload: LogBatchPayload | null;
}

export const FIELD_OF_BLOCK: Readonly<Record<LogBlock, RowField>> = {
  future_date: "ticket",
  ticket_missing: "ticket",
  duration_missing: "duration",
  description_missing: "description",
  ticket_not_found: "ticket",
  ticket_forbidden: "ticket",
};

/** Có hiện "Sửa dòng này" không (192): không khi đang ghi Jira; bảng còn thay đổi thì chỉ dòng của ngày đang sửa, sang ngày khác là mất nháp. */
export function canEditLine(input: { readonly logging: boolean; readonly lineDate: string; readonly boardDate: string | null; readonly boardDirty: boolean }): boolean {
  return !input.logging && (!input.boardDirty || input.lineDate === input.boardDate);
}

function lineView(line: LogBatchPreviewDto["lines"][number]): LogLineView {
  return {
    entryId: line.entryId,
    ticket: line.logTicket ?? t.empty,
    duration: line.durationMinutes === null ? t.empty : minutesText(line.durationMinutes),
    startTime: line.startTime,
    description: line.description,
    blocked: line.blocks.length > 0,
    blocks: line.blocks.map((code) => ({ code, label: t.block[code] })),
    editField: line.blocks[0] === undefined ? null : FIELD_OF_BLOCK[line.blocks[0]],
    warnings: line.warnings.map((code) => ({ code, label: t.warning[code] })),
    duplicates: line.duplicates.map(duplicateView),
    guessed: line.dateGuessed === true,
  };
}

function dayMoveView(preview: LogBatchPreviewDto, date: string, uncertain: ReadonlyMap<number, readonly string[]>): Pick<LogDayView, "relative" | "entryIds" | "guessed" | "canMoveToYesterday"> {
  const lines = preview.lines.filter((l) => l.date === date);
  const relative = relativeDayOf(date, preview.today);
  return {
    relative,
    entryIds: lines.map((l) => l.entryId),
    guessed: lines.filter((l) => l.dateGuessed === true).length,
    canMoveToYesterday: relative === "today" && lines.length > 0 && !lines.some((l) => l.duplicates.length > 0 || uncertain.has(l.entryId)),
  };
}

/** Tóm tắt, ngày, ticket, dòng và nút của hộp theo các ngày đang chọn (UI-2, UI-5 làm rõ 3–4). */
export function selectionView(preview: LogBatchPreviewDto, selection: DaySelection, uncertain: ReadonlyMap<number, readonly string[]> = new Map()): SelectionView {
  const chosen = preview.days.filter((d) => isSelected(selection, d.date));
  const chosenDates = new Set(chosen.map((d) => d.date));
  const lines = preview.lines.filter((l) => chosenDates.has(l.date));
  const loggable = lines.filter((l) => l.blocks.length === 0);
  const blocked = lines.length - loggable.length;
  const minutes = loggable.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
  const loggableDays = chosen.filter((d) => loggable.some((l) => l.date === d.date));
  const duplicateCount = loggable.filter((l) => l.warnings.includes("possible_duplicate")).length;

  const byTicket = new Map<string, { summary: string | null; lines: number; minutes: number }>();
  for (const l of loggable) {
    const key = l.logTicket ?? "";
    const cur = byTicket.get(key) ?? { summary: l.issueSummary ?? preview.tickets.find((x) => x.ticket === key)?.summary ?? null, lines: 0, minutes: 0 };
    byTicket.set(key, { ...cur, lines: cur.lines + 1, minutes: cur.minutes + (l.durationMinutes ?? 0) });
  }
  const tickets = [...byTicket.entries()]
    .map(([ticket, v]) => ({ ticket, summary: v.summary, lines: v.lines, minutes: v.minutes, duration: minutesText(v.minutes) }))
    .sort((a, b) => b.minutes - a.minutes || (a.ticket < b.ticket ? -1 : a.ticket > b.ticket ? 1 : 0));

  const n = loggable.length;
  const empty: EmptyReason | null = preview.lines.length === 0 ? "no_draft" : chosen.length === 0 ? "none_selected" : n === 0 ? "all_blocked" : null;
  const overLimit = n > MAX_BATCH_LINES;
  const canConfirm = n > 0 && !overLimit;
  return {
    summary: {
      loggable: n,
      blocked,
      text: n === 0 ? t.summaryNone : t.summary(n, minutesText(minutes), loggableDays.length),
      sub: blocked > 0 ? t.summaryBlocked(blocked) : t.summaryNoBlocked,
    },
    duplicates: { count: duplicateCount, text: duplicateCount > 0 ? t.duplicate.summary(duplicateCount) : null },
    duplicateUnavailable: preview.duplicateCheck === "unavailable" ? t.duplicate.unavailable : null,
    days: preview.days.map((d) => ({
      ...dayMoveView(preview, d.date, uncertain),
      date: d.date,
      label: dayLabel(d.date),
      selected: chosenDates.has(d.date),
      loggableLines: d.loggableLines,
      loggableMinutes: d.loggableMinutes,
      stats: t.dayStats(d.loggableLines + d.blockedLines, minutesText(d.loggableMinutes), d.blockedLines),
    })),
    tickets,
    groups: chosen
      .map((d) => ({ date: d.date, label: dayLabel(d.date), listLabel: t.linesLabel(dayLabel(d.date)), lines: lines.filter((l) => l.date === d.date).map(lineView).sort((a, b) => Number(b.blocked) - Number(a.blocked)) }))
      .filter((g) => g.lines.length > 0),
    confirmLabel: t.confirm(n),
    canConfirm,
    empty,
    overLimit,
    payload: canConfirm ? { days: loggableDays.map((d) => ({ date: d.date, version: d.version })), entryIds: loggable.map((l) => l.entryId), starts: loggable.flatMap((l) => (l.startTime === null ? [] : [{ entryId: l.entryId, startTime: l.startTime }])) } : null,
  };
}

// ---- Notice (lỗi preview / lỗi lô) ----

export interface LogNoticeView {
  readonly error: string;
  readonly reason?: string;
  readonly kind?: string;
  readonly variant: "warning" | "error";
  readonly title: string | null;
  readonly body: string;
  /** Link "Mở trang Kết nối Jira" (`/worklog-assistant`, cùng tab). */
  readonly connectLink: boolean;
  /** Nút "Thử lại" (gọi lại preview). */
  readonly retry: boolean;
}

/** Câu theo `kind` của lỗi kiểm Jira (`jira_check_failed`, `identity_check_failed`). Mã ngoài bảng copy (vd `forbidden`) → câu mã HTTP. */
export function checkSentence(check: JiraCheckDto): string {
  const c = t.notice.check;
  switch (check.kind) {
    case "unreachable":
      return c.unreachable;
    case "redirect":
      return c.redirect;
    case "not_jira":
      return c.not_jira;
    case "forbidden":
      return c.http(check.status ?? 403);
    default:
      return check.status !== undefined ? c.http(check.status) : c.unreachable;
  }
}

function connectionNotice(error: "not_connected" | "needs_reentry" | "jira_url_not_set", reason?: "identity_changed"): LogNoticeView {
  const n = t.notice;
  if (error === "jira_url_not_set") return { error, variant: "warning", title: n.jira_url_not_set.title, body: n.jira_url_not_set.body, connectLink: false, retry: false };
  if (error === "not_connected") return { error, variant: "warning", title: n.not_connected.title, body: n.not_connected.body, connectLink: true, retry: false };
  return {
    error,
    ...(reason !== undefined ? { reason } : {}),
    variant: "warning",
    title: n.needs_reentry.title,
    body: reason === "identity_changed" ? n.needs_reentry.identityChanged : n.needs_reentry.body,
    connectLink: true,
    retry: false,
  };
}

/**
 * Notice theo Loại Jira (102): `not_connected` nói "email và API token" khi loại là Cloud; loại đang tải hay lỗi, và mọi Notice khác, giữ
 * nguyên (câu `needs_reentry` đã chung chung "token Jira").
 */
export function noticeForFlavor(notice: LogNoticeView, flavor: JiraFlavor | undefined): LogNoticeView {
  if (notice.error !== "not_connected" || copyFlavorOf(flavor) !== "cloud") return notice;
  return { ...notice, body: t.notice.notConnectedCloud };
}

/** Lỗi `GET /log-batch/preview` → Notice của trạng thái `error` (UI-3). */
export function previewNoticeView(failure: PreviewFailure): LogNoticeView {
  const n = t.notice;
  switch (failure.error) {
    case "not_connected":
    case "needs_reentry":
    case "jira_url_not_set":
      return connectionNotice(failure.error);
    case "jira_check_failed":
      return {
        error: failure.error,
        kind: failure.check.kind,
        variant: "error",
        title: n.jira_check_failed.title,
        body: checkSentence(failure.check) + n.jira_check_failed.suffix,
        connectLink: false,
        retry: true,
      };
    case "too_many_tickets":
      return { error: failure.error, variant: "warning", title: n.too_many_tickets.title(failure.max), body: n.too_many_tickets.body(failure.max), connectLink: false, retry: false };
    case "invalid_date":
      return { error: failure.error, variant: "error", title: n.invalid_date.title, body: n.invalid_date.body, connectLink: false, retry: false };
    case "app_error":
      return { error: failure.error, variant: "error", title: n.preview_app_error.title, body: n.preview_app_error.body, connectLink: false, retry: true };
  }
}

export type BatchFailureView =
  /** Lô làm lại được: Notice ở vùng alert đầu thân, hộp giữ `ready`; `recheck` = tự gọi lại preview (D-13, UI-2). */
  | { readonly place: "ready"; readonly notice: LogNoticeView; readonly recheck: boolean }
  /** Lô không làm lại được trong hộp: trạng thái `error`, không nút xác nhận. */
  | { readonly place: "error"; readonly notice: LogNoticeView };

export function batchFailureView(failure: BatchFailure): BatchFailureView {
  const n = t.notice;
  switch (failure.error) {
    case "draft_changed":
      return { place: "ready", recheck: true, notice: { error: failure.error, variant: "warning", title: n.draft_changed.title, body: n.draft_changed.body, connectLink: false, retry: false } };
    case "lines_blocked":
      return { place: "ready", recheck: true, notice: { error: failure.error, variant: "warning", title: n.lines_blocked.title, body: n.lines_blocked.body, connectLink: false, retry: false } };
    case "batch_in_progress":
      return {
        place: "ready",
        recheck: false,
        notice: { error: failure.error, variant: "warning", title: n.batch_in_progress.title, body: n.batch_in_progress.body, connectLink: false, retry: false },
      };
    case "identity_check_failed":
      return {
        place: "ready",
        recheck: false,
        notice: {
          error: failure.error,
          kind: failure.check.kind,
          variant: "error",
          title: n.identity_check_failed.title,
          body: checkSentence(failure.check) + n.identity_check_failed.suffix,
          connectLink: false,
          retry: false,
        },
      };
    case "too_many_lines":
      return { place: "ready", recheck: false, notice: { error: failure.error, variant: "warning", title: null, body: n.too_many_lines.body, connectLink: false, retry: false } };
    case "needs_reentry":
      return { place: "error", notice: connectionNotice("needs_reentry", failure.reason) };
    case "not_connected":
    case "jira_url_not_set":
      return { place: "error", notice: connectionNotice(failure.error) };
    case "app_error":
      return { place: "error", notice: { error: failure.error, variant: "error", title: n.batch_app_error.title, body: n.batch_app_error.body, connectLink: false, retry: false } };
  }
}

/**
 * Sau lô: ngày cần làm mới nháp (+ refetch khối Đã log một lần, invalidate query nhắc), hoặc `null` khi không cần. 200, `draft_changed`,
 * `lines_blocked` và lô không có response (có thể đã chạy một phần) đều làm mới (UI-2 "Sau response 200").
 */
export function datesToRefresh(outcome: BatchOutcome, sent: LogBatchPayload): string[] | null {
  const sentDates = sent.days.map((d) => d.date);
  if (outcome.ok) return [...new Set([...outcome.result.days.map((d) => d.date), ...sentDates])];
  switch (outcome.failure.error) {
    case "draft_changed":
      return [...new Set([...outcome.failure.dates, ...sentDates])];
    case "lines_blocked":
    case "app_error":
      return sentDates;
    default:
      return null;
  }
}

// ---- Kết quả ----

export type ResultTone = "ok" | "failed" | "warning" | "neutral";

export interface ResultRowView {
  readonly entryId: number;
  readonly status: LogLineStatus;
  readonly statusLabel: string;
  readonly tone: ResultTone;
  readonly ticket: string;
  readonly duration: string;
  readonly description: string;
  readonly issueUrl: string | null;
  readonly worklogId: string | null;
  readonly warnings: ReadonlyArray<CodeView<LogVerifyWarning>>;
  readonly error: { readonly kind: string; readonly text: string; readonly tone: "failed" | "warning" } | null;
  /** Câu Jira đã làm sạch, mỗi câu một dòng "Jira báo: …" (chữ thuần). */
  readonly messages: readonly string[];
  readonly notAttempted: string | null;
}

export interface ResultView {
  readonly logged: number;
  readonly total: number;
  readonly summary: string;
  readonly sub: string | null;
  readonly stopped: { readonly reason: LogBatchStopped; readonly text: string; readonly connectLink: boolean } | null;
  readonly groups: ReadonlyArray<{ readonly date: string; readonly label: string; readonly rows: readonly ResultRowView[] }>;
  /** "Kiểm lại dòng còn lại" (UI-6): có dòng lỗi/chưa log và lô không dừng vì "không rõ" hay lưu trữ. */
  readonly recheck: boolean;
}

const TONE: Readonly<Record<LogLineStatus, ResultTone>> = { logged: "ok", failed: "failed", uncertain: "warning", not_attempted: "neutral" };

/** Câu lỗi của một dòng theo trạng thái và `kind` (UI-3). */
export function lineErrorText(r: LogLineResultDto): string | null {
  const e = r.error;
  if (e === undefined || (r.status !== "failed" && r.status !== "uncertain")) return null;
  const u = t.uncertain;
  if (r.status === "failed") {
    const f = t.failed;
    switch (e.kind) {
      case "rejected":
      case "forbidden":
      case "not_found":
      case "unauthorized":
      case "unreachable":
        return f[e.kind];
      case "http":
        return f.http(e.status ?? 0);
      default:
        break; // kind của nhánh "không rõ" lỡ đi kèm `failed`: dùng câu "không rõ" bên dưới (không câu nhắc)
    }
  }
  let text: string;
  switch (e.kind) {
    case "unreachable":
      text = e.reason === "timeout" ? u.timeout : u.network;
      break;
    case "not_jira":
      text = u.not_jira;
      break;
    case "redirect":
      text = u.redirect;
      break;
    case "http":
      text = u.http(e.status ?? 0);
      break;
    case "storage":
      text = u.storage;
      break;
    default:
      text = u.network;
  }
  return r.status === "uncertain" ? text + u.hint : text;
}

/** Kết quả lô → các hàng theo ngày (ticket/giờ/description lấy từ preview theo `entryId`, UI-5 làm rõ 8). */
export function resultView(result: LogBatchResultDto, preview: LogBatchPreviewDto | null): ResultView {
  const lineOf = new Map((preview?.lines ?? []).map((l) => [l.entryId, l]));
  const rows: ResultRowView[] = result.results.map((r) => {
    const line = lineOf.get(r.entryId);
    const errorText = lineErrorText(r);
    const logged = r.status === "logged";
    return {
      entryId: r.entryId,
      status: r.status,
      statusLabel: t.status[r.status],
      tone: TONE[r.status],
      ticket: r.logTicket,
      duration: line?.durationMinutes != null ? minutesText(line.durationMinutes) : t.empty,
      description: line?.description ?? "",
      issueUrl: logged ? (r.issueUrl ?? null) : null,
      worklogId: logged && r.worklogId !== undefined ? t.worklogId(r.worklogId) : null,
      warnings: logged ? (r.warnings ?? []).map((code) => ({ code, label: t.verify[code] })) : [],
      error: errorText === null || r.error === undefined ? null : { kind: r.error.kind, text: errorText, tone: r.status === "failed" ? "failed" : "warning" },
      messages: !logged ? (r.error?.messages ?? []).map(t.jiraSays) : [],
      notAttempted: r.status === "not_attempted" ? t.notAttempted : null,
    };
  });
  const logged = rows.filter((r) => r.status === "logged").length;
  const dates: string[] = [];
  for (const r of result.results) if (!dates.includes(r.date)) dates.push(r.date);
  const stopped = result.stopped;
  return {
    logged,
    total: rows.length,
    summary: t.resultSummary(logged, rows.length),
    sub: logged < rows.length ? t.resultSub : null,
    stopped: stopped === null ? null : { reason: stopped, text: t.stopped[stopped], connectLink: stopped === "unauthorized" },
    groups: dates.map((date) => ({ date, label: dayLabel(date), rows: rows.filter((_, i) => result.results[i]!.date === date) })),
    recheck: rows.some((r) => r.status === "failed" || r.status === "not_attempted") && stopped !== "uncertain" && stopped !== "storage",
  };
}

// ---- Trạng thái hộp ----

export type LogDialogPhase = "checking" | "ready" | "logging" | "done" | "error";

/** Kết quả lô giữ trong hộp: đã có kết quả theo dòng, hoặc lỗi không làm lại được (`error`). */
export type BatchPanel = { readonly kind: "done"; readonly result: LogBatchResultDto } | { readonly kind: "error"; readonly notice: LogNoticeView } | null;

/** `data-state` của hộp (UI-2, UI-5 làm rõ 2): đang gửi thắng mọi thứ (khoá ngay khi bấm, trước khi gửi request). */
export function dialogPhase(input: { readonly sending: boolean; readonly batch: BatchPanel; readonly fetching: boolean; readonly read: PreviewRead | undefined }): LogDialogPhase {
  if (input.sending) return "logging";
  if (input.batch !== null) return input.batch.kind === "done" ? "done" : "error";
  if (input.fetching || input.read === undefined) return "checking";
  return input.read.ok ? "ready" : "error";
}
