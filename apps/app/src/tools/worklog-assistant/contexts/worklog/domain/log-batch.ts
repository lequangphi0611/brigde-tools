import type { JiraCreatedWorklog, JiraUnreachableReason, JiraWorklogStarted, JiraWorklogWrite, WorklogWriteRequest } from "../../../shared/ports/jira-gateway.port.ts";
import { MAX_BATCH_LINES, type DraftLineCheck } from "./log-check.ts";
import { vnDateOf, vnDayBounds, type VnDate } from "./vn-date.ts";
import type { AiOrigin, DraftEntry } from "./worklog-draft.ts";

/**
 * Lô log lên Jira (096 D-5, D-6, D-9, D-11): tóm tắt hộp xác nhận, worklog gửi đi, đọc lại lần ghi, phân loại kết quả ghi, làm sạch thông
 * điệp Jira, số đo G2/G3. Thuần: không I/O, không đồng hồ.
 */

// ---- D-5: tóm tắt hộp xác nhận ----

/** Một dòng đã kiểm cho tóm tắt. */
export interface CheckedLine {
  readonly entry: Pick<DraftEntry, "id" | "date" | "logTicket" | "durationMinutes">;
  readonly check: DraftLineCheck;
}

export interface BatchDaySummary {
  readonly date: VnDate;
  readonly version: number;
  readonly loggableMinutes: number;
  readonly loggableLines: number;
  readonly blockedLines: number;
}
export interface BatchTicketSummary {
  readonly ticket: string;
  readonly summary: string | null;
  readonly lines: number;
  readonly minutes: number;
}
export interface BatchSummary {
  /** Chỉ ngày có ít nhất một dòng nháp, tăng dần theo ngày. */
  readonly days: readonly BatchDaySummary[];
  /** Ticket của dòng loggable: phút giảm dần rồi theo khoá. */
  readonly tickets: readonly BatchTicketSummary[];
  readonly loggableLines: number;
  readonly blockedLines: number;
  /** Loggable > `MAX_BATCH_LINES`. */
  readonly overLimit: boolean;
}

const isLoggable = (l: CheckedLine): boolean => l.check.blocks.length === 0;

/**
 * Tóm tắt (096 D-5): theo ngày (phút và số dòng chỉ cộng dòng loggable; ngày không có dòng nào bị bỏ), theo ticket (dòng loggable; summary
 * từ `readIssue`, vắng → `null`), tổng loggable/bị chặn, `overLimit`. Mọi số do code tính. Không gồm giờ đã log trên Jira. Thuần.
 */
export function batchSummaryOf(input: {
  readonly versions: ReadonlyMap<VnDate, number>;
  readonly lines: readonly CheckedLine[];
  readonly summaries: ReadonlyMap<string, string | null>;
}): BatchSummary {
  const byDay = new Map<VnDate, { minutes: number; loggable: number; blocked: number }>();
  const byTicket = new Map<string, { lines: number; minutes: number }>();
  for (const l of input.lines) {
    const day = byDay.get(l.entry.date) ?? { minutes: 0, loggable: 0, blocked: 0 };
    byDay.set(l.entry.date, day);
    if (!isLoggable(l)) {
      day.blocked += 1;
      continue;
    }
    const minutes = l.entry.durationMinutes ?? 0;
    day.loggable += 1;
    day.minutes += minutes;
    const ticket = l.entry.logTicket ?? "";
    const t = byTicket.get(ticket) ?? { lines: 0, minutes: 0 };
    byTicket.set(ticket, { lines: t.lines + 1, minutes: t.minutes + minutes });
  }
  const days = [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, d]) => ({ date, version: input.versions.get(date) ?? 0, loggableMinutes: d.minutes, loggableLines: d.loggable, blockedLines: d.blocked }));
  const tickets = [...byTicket.entries()]
    .map(([ticket, t]) => ({ ticket, summary: input.summaries.get(ticket) ?? null, lines: t.lines, minutes: t.minutes }))
    .sort((a, b) => b.minutes - a.minutes || (a.ticket < b.ticket ? -1 : a.ticket > b.ticket ? 1 : 0));
  const loggableLines = input.lines.filter(isLoggable).length;
  return { days, tickets, loggableLines, blockedLines: input.lines.length - loggableLines, overLimit: loggableLines > MAX_BATCH_LINES };
}

// ---- D-6: worklog gửi lên Jira ----

/** Giờ bắt đầu của dòng đầu mỗi ngày trong lô và giờ bắt đầu muộn nhất (phút từ 00:00 VN): mọi giờ trong [09:00, 16:00] vẫn cùng ngày lịch nếu Jira hiểu lệch ±7 giờ. */
export const WORKLOG_FIRST_START_MINUTES = 9 * 60;
export const WORKLOG_LAST_START_MINUTES = 16 * 60;

const pad = (n: number): string => String(n).padStart(2, "0");

/** Khoảng giờ đã có worklog của một ngày (phút từ 00:00 VN, `[start, end)`). */
export interface BusySlot {
  readonly date: VnDate;
  readonly start: number;
  readonly end: number;
}

/** Khoảng giờ của một worklog đã có trên Jira (192 AC-30); phút lẻ làm tròn ra ngoài. */
export function busySlotOf(worklog: { readonly startedAt: string; readonly timeSpentSeconds: number }): BusySlot {
  const at = new Date(worklog.startedAt);
  const date = vnDateOf(at);
  const start = (at.getTime() - vnDayBounds(date).start.getTime()) / 60_000;
  return { date, start: Math.floor(start), end: Math.ceil(start + worklog.timeSpentSeconds / 60) };
}

/** Chỗ của một dòng trong ngày: phút bắt đầu từ 00:00 VN; `overlaps` khi hết chỗ trống và phải chồng giờ. */
export interface PlacedStart {
  readonly start: number;
  readonly overlaps: boolean;
}

/**
 * Xếp giờ bắt đầu cho từng dòng (192 AC-30), theo thứ tự đầu vào: chỗ trống đầu tiên từ 09:00 đủ cho cả dòng, không chạm worklog đã có hay
 * dòng xếp trước. Không còn chỗ bắt đầu trước hoặc đúng 16:00 → 16:00 và `overlaps`. Không worklog nào thì như 096 D-6: 09:00 rồi nối tiếp. Thuần.
 */
export function placeStarts(lines: ReadonlyArray<{ readonly date: VnDate; readonly durationMinutes: number }>, busy: readonly BusySlot[] = []): PlacedStart[] {
  const slots: BusySlot[] = [...busy];
  return lines.map(({ date, durationMinutes }) => {
    let start = WORKLOG_FIRST_START_MINUTES;
    for (const s of slots.filter((x) => x.date === date).sort((a, b) => a.start - b.start)) if (s.end > start && s.start < start + durationMinutes) start = s.end;
    const overlaps = start > WORKLOG_LAST_START_MINUTES;
    if (overlaps) start = WORKLOG_LAST_START_MINUTES;
    slots.push({ date, start, end: start + durationMinutes });
    return { start, overlaps };
  });
}

/** Phút từ 00:00 → `HH:mm`. */
export const startTimeOf = (minutes: number): string => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** `HH:mm` trình duyệt gửi lại lúc xác nhận → phút; ngoài khoảng app tự xếp (09:00–16:00) hay sai dạng → `null`. */
export function parseStartTime(raw: string): number | null {
  if (!/^\d{2}:[0-5]\d$/.test(raw)) return null;
  const minutes = Number(raw.slice(0, 2)) * 60 + Number(raw.slice(3));
  return minutes >= WORKLOG_FIRST_START_MINUTES && minutes <= WORKLOG_LAST_START_MINUTES ? minutes : null;
}

/** Một dòng sẽ ghi, theo thứ tự ghi (ngày tăng dần, thứ tự trong nháp). */
export interface LineToWrite {
  readonly date: VnDate;
  readonly durationMinutes: number;
  readonly description: string;
}

/**
 * Worklog gửi đi cho từng dòng của lô (096 D-6), cùng thứ tự đầu vào: `comment` = description, `timeSpentSeconds` = phút × 60, `started` =
 * ngày của dòng + giờ VN dạng `YYYY-MM-DDTHH:mm:00.000+0700`. `starts` (phút, cùng thứ tự) là giờ người dùng đã thấy ở hộp xác nhận; vắng
 * (tab mở từ bản cũ) thì tự xếp mà không biết worklog đã có. Thuần.
 */
export function worklogRequestsOf(lines: readonly LineToWrite[], starts: readonly number[] = placeStarts(lines).map((p) => p.start)): WorklogWriteRequest[] {
  return lines.map((line, i) => {
    const started = `${line.date}T${startTimeOf(starts[i] ?? WORKLOG_FIRST_START_MINUTES)}:00.000+0700` as JiraWorklogStarted;
    return { comment: line.description, started, timeSpentSeconds: line.durationMinutes * 60 };
  });
}

/** Thân JSON của lần ghi (096 D-6): đúng ba khoá theo thứ tự cố định, dựng từ ba trường của kiểu (trường thừa của object bị bỏ). Adapter và fake dùng chung. */
export function worklogWriteBodyOf(request: WorklogWriteRequest): string {
  return JSON.stringify({ comment: request.comment, started: request.started, timeSpentSeconds: request.timeSpentSeconds });
}

// ---- D-6: đọc lại response của lần ghi ----

export type LoggedCheck = "check_day" | "check_author";

/**
 * Đọc lại worklog Jira vừa tạo (096 D-6), không tốn request: ngày VN của `startedAt` khác ngày của dòng → `check_day`; tác giả (`key`, Jira
 * không trả `key` thì `name`) khác liên kết định danh, hoặc không có tác giả → `check_author`. Thuần.
 */
export function verifyLogged(worklog: JiraCreatedWorklog, expected: { readonly date: VnDate; readonly jiraKey: string; readonly jiraName: string }): LoggedCheck[] {
  const out: LoggedCheck[] = [];
  if (vnDateOf(new Date(worklog.startedAt)) !== expected.date) out.push("check_day");
  const { key, name } = worklog.author;
  const sameAuthor = key !== null ? key === expected.jiraKey : name !== null && name === expected.jiraName;
  if (!sameAuthor) out.push("check_author");
  return out;
}

// ---- D-7: thông điệp lỗi của Jira ----

/** Số câu tối đa và độ dài tối đa mỗi câu (code point) của thông điệp Jira đã làm sạch. */
export const JIRA_MESSAGE_MAX_COUNT = 3;
export const JIRA_MESSAGE_MAX_LENGTH = 200;

function cleanMessage(raw: string): string {
  const flat = raw.replace(/\p{Cc}/gu, " ").replace(/\s+/gu, " ").trim();
  const chars = [...flat];
  return chars.length > JIRA_MESSAGE_MAX_LENGTH ? chars.slice(0, JIRA_MESSAGE_MAX_LENGTH).join("") : flat;
}

/**
 * Thông điệp từ thân lỗi kiểu Jira `{ errorMessages: [...], errors: { ... } }` (096 D-7): chuỗi của `errorMessages[]` rồi giá trị chuỗi của
 * `errors{}`; bỏ ký tự điều khiển, gộp khoảng trắng, mỗi câu ≤ 200 ký tự, bỏ câu rỗng, tối đa 3 câu. Thân không phải object → rỗng. Không
 * giữ khoá của `errors` hay trường nào khác. Thuần.
 */
export function jiraMessagesOf(body: unknown): string[] {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return [];
  const { errorMessages, errors } = body as Record<string, unknown>;
  const raw: string[] = [];
  if (Array.isArray(errorMessages)) for (const m of errorMessages) if (typeof m === "string") raw.push(m);
  if (errors !== null && typeof errors === "object" && !Array.isArray(errors)) for (const v of Object.values(errors)) if (typeof v === "string") raw.push(v);
  const out: string[] = [];
  for (const m of raw) {
    const clean = cleanMessage(m);
    if (clean !== "") out.push(clean);
    if (out.length === JIRA_MESSAGE_MAX_COUNT) break;
  }
  return out;
}

/** Thân text của response lỗi → thông điệp (JSON hỏng → rỗng). */
export function jiraMessagesOfText(text: string): string[] {
  try {
    return jiraMessagesOf(JSON.parse(text));
  } catch {
    return [];
  }
}

// ---- D-9: phân loại một lần ghi không tạo được worklog ----

export type LogLineErrorKind = "rejected" | "forbidden" | "not_found" | "unauthorized" | "unreachable" | "redirect" | "http" | "not_jira" | "storage";
export interface LogLineError {
  readonly kind: LogLineErrorKind;
  readonly status?: number;
  readonly reason?: JiraUnreachableReason;
  readonly messages?: readonly string[];
}
export type LogBatchStop = "unauthorized" | "unreachable" | "uncertain" | "deadline" | "storage";

/**
 * Một lần ghi không `created` (096 D-9): `failed` + đi tiếp (400, 403, 404, 4xx khác); `failed` + dừng (401 → `unauthorized`; chưa tới Jira:
 * `dns`/`refused`/`tls` → `unreachable`); `uncertain` + dừng (`timeout`/`network`, `not_jira`, `redirect`, 5xx: Jira có thể đã tạo). Thuần.
 */
export function writeFailureOf(write: Exclude<JiraWorklogWrite, { readonly kind: "created" }>): {
  readonly status: "failed" | "uncertain";
  readonly stop: Exclude<LogBatchStop, "deadline" | "storage"> | null;
  readonly error: LogLineError;
} {
  switch (write.kind) {
    case "rejected":
      return { status: "failed", stop: null, error: { kind: "rejected", status: 400, messages: write.messages } };
    case "forbidden":
      return { status: "failed", stop: null, error: { kind: "forbidden", messages: write.messages } };
    case "not_found":
      return { status: "failed", stop: null, error: { kind: "not_found" } };
    case "unauthorized":
      return { status: "failed", stop: "unauthorized", error: { kind: "unauthorized" } };
    case "http":
      return write.status >= 500
        ? { status: "uncertain", stop: "uncertain", error: { kind: "http", status: write.status, messages: write.messages } }
        : { status: "failed", stop: null, error: { kind: "http", status: write.status, messages: write.messages } };
    case "redirect":
      return { status: "uncertain", stop: "uncertain", error: { kind: "redirect", status: write.status } };
    case "not_jira":
      return { status: "uncertain", stop: "uncertain", error: { kind: "not_jira" } };
    case "unreachable":
      return write.reason === "dns" || write.reason === "refused" || write.reason === "tls"
        ? { status: "failed", stop: "unreachable", error: { kind: "unreachable", reason: write.reason } }
        : { status: "uncertain", stop: "uncertain", error: { kind: "unreachable", reason: write.reason } };
  }
}

// ---- D-11: số đo G2/G3 ----

export interface BatchMetrics {
  /** Số dòng `logged` có nguồn gốc AI. */
  readonly aiLines: number;
  /** Trong đó, số dòng có ticket lúc log bằng ticket AI đề xuất. */
  readonly keptTicket: number;
  /** Giây từ `aiOrigin.at` sớm nhất của các dòng `logged` tới lúc lô xong (xấp xỉ, Câu hỏi 7); không dòng AI nào → `null`. */
  readonly g2Seconds: number | null;
}

/** Số đo của một lô (096 D-11) trên các dòng đã log. Thời điểm `at` hỏng bị bỏ qua; G2 không âm. Thuần. */
export function batchMetricsOf(logged: ReadonlyArray<{ readonly logTicket: string | null; readonly aiOrigin: AiOrigin | null }>, finishedAtIso: string): BatchMetrics {
  const ai = logged.filter((l) => l.aiOrigin !== null);
  const keptTicket = ai.filter((l) => l.logTicket === l.aiOrigin?.aiEntry.logTicket).length;
  const times = ai.map((l) => Date.parse(l.aiOrigin?.at ?? "")).filter((t) => Number.isFinite(t));
  const finished = Date.parse(finishedAtIso);
  const g2Seconds = times.length === 0 || !Number.isFinite(finished) ? null : Math.max(0, Math.round((finished - Math.min(...times)) / 1000));
  return { aiLines: ai.length, keptTicket, g2Seconds };
}
