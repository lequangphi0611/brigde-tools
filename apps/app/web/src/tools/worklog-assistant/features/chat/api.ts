/**
 * DTO + gọi API chat soạn nháp và nháp theo ngày (095 D-11; khai báo lại, web không import server). Ngày, giờ tin và "hôm nay" do server
 * tính theo giờ VN: web hiển thị nguyên văn. Mọi hàm gọi không ném (trừ khi bị huỷ bằng `signal`): lỗi mạng / thân sai dạng → `app_error`.
 */

/** Lý do key/base URL của `GET /chat` và `409 ai_unavailable`; `shared_key_off` (115): admin tắt key chung cho Worklog Assistant, người dùng chưa có key riêng. */
export type CredentialReason = "key_not_set" | "key_needs_reentry" | "shared_key_off" | "base_url_not_set" | "base_url_needs_reentry";
export type AiFailReason = "timeout" | "key_rejected" | "access_denied" | "rate_limited" | "unreachable" | "bad_output" | "failed" | "aborted";
export type DraftAiKind = "operations" | "clarify" | "off_topic" | "question" | "log_request";
export type TicketSource = "rules" | "user" | "outside";
export type DraftChange = "added" | "updated" | "deleted";

export interface ChatTableRowDto {
  readonly entryId: number;
  readonly date: string;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly change: DraftChange;
  readonly ticketSource: TicketSource | null;
}

export interface ChatTableTotalDto {
  readonly date: string;
  readonly draftMinutes: number;
  readonly loggedSeconds: number | null;
}

export interface ChatTableDto {
  readonly snapshotAt: string;
  readonly rows: readonly ChatTableRowDto[];
  readonly totals: readonly ChatTableTotalDto[];
}

/** Câu trả lời câu hỏi trong chat (101 D-7): chữ nằm ở `text` của tin; đây chỉ là mã, khoảng và bảng worklog đã log. */
export type QuestionType = "worklogs" | "short_days" | "rule" | "other_person" | "unsupported";
export type QuestionStatus = "answered" | "range_invalid" | "range_future" | "range_too_long" | "ticket_invalid" | "project_not_found" | "no_rule_set" | "jira_unavailable";
export type JiraUnavailableReason = "jira_url_not_set" | "not_connected" | "needs_reentry" | "jira_read_failed";
export type AnswerLink = "rules" | "jira_connection" | "calendar";

export interface LoggedRowDto {
  readonly date: string;
  /** `HH:mm` giờ VN do server tính. */
  readonly startTime: string;
  readonly issueKey: string;
  readonly issueSummary: string | null;
  readonly seconds: number;
  readonly issueUrl: string;
  /** Description worklog (113 D-4, ảnh chụp lúc trả lời; có thể nhiều dòng); vắng = worklog không có description. */
  readonly description?: string;
}

export interface LoggedTableDto {
  readonly snapshotAt: string;
  readonly rows: readonly LoggedRowDto[];
  readonly totalSeconds: number;
  readonly count: number;
  readonly shown: number;
}

export interface QuestionAnswerDto {
  readonly type: QuestionType;
  readonly status: QuestionStatus;
  readonly reason?: JiraUnavailableReason;
  readonly link: AnswerLink | null;
  readonly range: { readonly from: string; readonly to: string } | null;
  readonly logged: LoggedTableDto | null;
}

export interface ChatMessageDto {
  readonly id: number;
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly createdAt: string;
  /** `HH:mm` giờ VN do server tính. */
  readonly createdTime: string;
  readonly kind?: DraftAiKind;
  readonly focusDate?: string | null;
  readonly table?: ChatTableDto;
  readonly answer?: QuestionAnswerDto;
}

export interface ChatDto {
  readonly ai: "ready" | CredentialReason;
  readonly ruleSet: { readonly ruleSetId: number; readonly version: number } | null;
  readonly messages: readonly ChatMessageDto[];
}

export interface DraftEntryDto {
  readonly id: number;
  readonly date: string;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly ticketSource: TicketSource | null;
  readonly fromAi: boolean;
  /** 202: chỉ có khi ngày của dòng đang là ngày đoán. */
  readonly dateGuessed?: true;
  /** 205: chỉ có khi người dùng đang giữ, không cho tự log. */
  readonly held?: true;
  /** 206: chỉ có khi chưa rõ dòng đã ghi lên Jira chưa. */
  readonly uncertain?: true;
  /** 206: link ticket đã gửi; chỉ có khi `uncertain`. */
  readonly issueUrl?: string;
  /** 206: ticket đã gửi (không phải ticket đang sửa). */
  readonly uncertainTicket?: string;
}

/** Hai dấu của dòng nháp đi theo dòng: chỉ mang khoá đang bật; dấu chưa rõ kèm ticket đã gửi. */
export const marksOf = (row: { readonly held?: boolean | undefined; readonly uncertain?: boolean | undefined; readonly uncertainTicket?: string | null | undefined }): { readonly held?: true; readonly uncertain?: true; readonly uncertainTicket?: string } => ({
  ...(row.held === true ? { held: true as const } : {}),
  ...(row.uncertain === true ? { uncertain: true as const, ...(row.uncertainTicket ? { uncertainTicket: row.uncertainTicket } : {}) } : {}),
});

export interface DraftDayDto {
  readonly date: string;
  readonly today: string;
  readonly version: number;
  readonly entries: readonly DraftEntryDto[];
}

/** Thân `PUT /drafts/:date`. */
export interface DraftDayPayload {
  readonly baseVersion: number;
  readonly entries: ReadonlyArray<{
    readonly id: number | null;
    readonly logTicket: string | null;
    readonly workRef: string | null;
    readonly durationMinutes: number | null;
    readonly description: string;
    /** Chỉ dòng mới (`id: null`): giữ dấu của dòng vừa xoá khi "Hoàn tác" (205, 206). */
    readonly held?: true;
    readonly uncertain?: true;
    readonly uncertainTicket?: string;
  }>;
}

export interface DraftIssue {
  readonly path: string;
  readonly code: string;
}

export type DraftDayRead = { readonly kind: "ok"; readonly day: DraftDayDto } | { readonly kind: "invalid_date" } | { readonly kind: "app_error" };

export type SaveDraftOutcome =
  | { readonly kind: "ok"; readonly changed: boolean; readonly day: DraftDayDto }
  | { readonly kind: "invalid_draft"; readonly issues: readonly DraftIssue[] }
  | { readonly kind: "version_conflict"; readonly version: number | null }
  | { readonly kind: "invalid_date" }
  /** 096 D-8: một lô log của người này đang chạy (có thể ở tab khác); không ghi gì. */
  | { readonly kind: "batch_in_progress" }
  | { readonly kind: "app_error" };

export type TurnError =
  | { readonly error: "message_too_long"; readonly max: number }
  | { readonly error: "invalid_date" }
  | { readonly error: "turn_in_progress" }
  | { readonly error: "draft_changed" }
  | { readonly error: "batch_in_progress" }
  | { readonly error: "ai_unavailable"; readonly reason: CredentialReason }
  | { readonly error: "future_date"; readonly dates: readonly string[] }
  | { readonly error: "too_many_entries"; readonly date: string; readonly max: number }
  | { readonly error: "ai_failed"; readonly reason: AiFailReason }
  | { readonly error: "app_error" };

export type TurnOutcome =
  | { readonly ok: true; readonly messages: readonly ChatMessageDto[]; readonly focusDate: string | null; readonly changedDates: readonly string[] }
  | { readonly ok: false; readonly failure: TurnError };

export const chatQueryKey = ["worklog-assistant", "chat"] as const;
export const draftDayQueryKey = (date: string) => ["worklog-assistant", "drafts", date] as const;

const BASE = "/api/worklog-assistant";
const CREDENTIAL_REASONS: readonly string[] = ["key_not_set", "key_needs_reentry", "shared_key_off", "base_url_not_set", "base_url_needs_reentry"];
const AI_FAIL_REASONS: readonly string[] = ["timeout", "key_rejected", "access_denied", "rate_limited", "unreachable", "bad_output", "failed", "aborted"];
const KINDS: readonly string[] = ["operations", "clarify", "off_topic", "question", "log_request"];
const SOURCES: readonly string[] = ["rules", "user", "outside"];
const CHANGES: readonly string[] = ["added", "updated", "deleted"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const QUESTION_TYPES: readonly string[] = ["worklogs", "short_days", "rule", "other_person", "unsupported"];
const QUESTION_STATUSES: readonly string[] = ["answered", "range_invalid", "range_future", "range_too_long", "ticket_invalid", "project_not_found", "no_rule_set", "jira_unavailable"];
const JIRA_REASONS: readonly string[] = ["jira_url_not_set", "not_connected", "needs_reentry", "jira_read_failed"];
const ANSWER_LINKS: readonly string[] = ["rules", "jira_connection", "calendar"];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
const isDay = (x: unknown): x is string => typeof x === "string" && DAY_RE.test(x);
const isStrOrNull = (x: unknown): x is string | null => x === null || typeof x === "string";
const isIntOrNull = (x: unknown): x is number | null => x === null || isInt(x);
const isSource = (x: unknown): x is TicketSource | null => x === null || (typeof x === "string" && SOURCES.includes(x));

function parseList<T>(json: unknown, one: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(json)) return null;
  const out: T[] = [];
  for (const x of json) {
    const v = one(x);
    if (v === null) return null;
    out.push(v);
  }
  return out;
}

function parseTableRow(x: unknown): ChatTableRowDto | null {
  if (!isObject(x)) return null;
  const { entryId, date, logTicket, workRef, durationMinutes, description, change, ticketSource } = x;
  if (!isInt(entryId) || !isDay(date) || !isStrOrNull(logTicket) || !isStrOrNull(workRef) || !isIntOrNull(durationMinutes)) return null;
  if (typeof description !== "string" || typeof change !== "string" || !CHANGES.includes(change) || !isSource(ticketSource)) return null;
  return { entryId, date, logTicket, workRef, durationMinutes, description, change: change as DraftChange, ticketSource };
}

function parseTableTotal(x: unknown): ChatTableTotalDto | null {
  if (!isObject(x)) return null;
  const { date, draftMinutes, loggedSeconds } = x;
  if (!isDay(date) || !isInt(draftMinutes) || !isIntOrNull(loggedSeconds)) return null;
  return { date, draftMinutes, loggedSeconds };
}

function parseTable(x: unknown): ChatTableDto | null {
  if (!isObject(x) || typeof x.snapshotAt !== "string") return null;
  const rows = parseList(x.rows, parseTableRow);
  const totals = parseList(x.totals, parseTableTotal);
  return rows === null || totals === null ? null : { snapshotAt: x.snapshotAt, rows, totals };
}

function parseLoggedRow(x: unknown): LoggedRowDto | null {
  if (!isObject(x)) return null;
  const { date, startTime, issueKey, issueSummary, seconds, issueUrl, description } = x;
  if (!isDay(date) || typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime) || typeof issueKey !== "string" || !isStrOrNull(issueSummary)) return null;
  // Link ticket mở tab mới: chỉ nhận http(s) (server dựng `<địa chỉ Jira>/browse/<KEY>`).
  if (!isInt(seconds) || typeof issueUrl !== "string" || !/^https?:\/\//.test(issueUrl)) return null;
  // 113 D-5: khoá tuỳ chọn; có mà không phải chuỗi → hỏng như các khoá khác.
  if (description !== undefined && typeof description !== "string") return null;
  return { date, startTime, issueKey, issueSummary, seconds, issueUrl, ...(description !== undefined ? { description } : {}) };
}

function parseLogged(x: unknown): LoggedTableDto | null {
  if (!isObject(x) || typeof x.snapshotAt !== "string" || !isInt(x.totalSeconds) || !isInt(x.count) || !isInt(x.shown)) return null;
  const rows = parseList(x.rows, parseLoggedRow);
  return rows === null ? null : { snapshotAt: x.snapshotAt, rows, totalSeconds: x.totalSeconds, count: x.count, shown: x.shown };
}

function parseAnswer(x: unknown): QuestionAnswerDto | null {
  if (!isObject(x)) return null;
  const { type, status, reason, link, range, logged } = x;
  if (typeof type !== "string" || !QUESTION_TYPES.includes(type) || typeof status !== "string" || !QUESTION_STATUSES.includes(status)) return null;
  if (reason !== undefined && (typeof reason !== "string" || !JIRA_REASONS.includes(reason))) return null;
  if (link !== null && (typeof link !== "string" || !ANSWER_LINKS.includes(link))) return null;
  if (range !== null && (!isObject(range) || !isDay(range.from) || !isDay(range.to))) return null;
  const parsedLogged = logged === null ? null : parseLogged(logged);
  if (logged !== null && parsedLogged === null) return null;
  return {
    type: type as QuestionType,
    status: status as QuestionStatus,
    ...(reason !== undefined ? { reason: reason as JiraUnavailableReason } : {}),
    link: link as AnswerLink | null,
    range: range === null ? null : { from: range.from as string, to: range.to as string },
    logged: parsedLogged,
  };
}

export function parseChatMessage(x: unknown): ChatMessageDto | null {
  if (!isObject(x)) return null;
  const { id, role, text, createdAt, createdTime, kind, focusDate, table, answer } = x;
  if (!isInt(id) || (role !== "user" && role !== "assistant") || typeof text !== "string" || typeof createdAt !== "string") return null;
  if (typeof createdTime !== "string" || !/^\d{2}:\d{2}$/.test(createdTime)) return null;
  const base = { id, role, text, createdAt, createdTime } as const;
  if (role === "user") return base;
  if (kind !== undefined && (typeof kind !== "string" || !KINDS.includes(kind))) return null;
  if (focusDate !== undefined && focusDate !== null && !isDay(focusDate)) return null;
  const parsedTable = table === undefined ? undefined : parseTable(table);
  if (parsedTable === null) return null;
  const parsedAnswer = answer === undefined ? undefined : parseAnswer(answer);
  if (parsedAnswer === null) return null;
  return {
    ...base,
    ...(kind !== undefined ? { kind: kind as DraftAiKind } : {}),
    ...(focusDate !== undefined ? { focusDate } : {}),
    ...(parsedTable !== undefined ? { table: parsedTable } : {}),
    ...(parsedAnswer !== undefined ? { answer: parsedAnswer } : {}),
  };
}

/** JSON thô của `GET /chat` 200 → `ChatDto`; sai dạng → `null`. */
export function parseChat(json: unknown): ChatDto | null {
  if (!isObject(json)) return null;
  const { ai, ruleSet, messages } = json;
  if (typeof ai !== "string" || (ai !== "ready" && !CREDENTIAL_REASONS.includes(ai))) return null;
  let rs: ChatDto["ruleSet"] = null;
  if (ruleSet !== null) {
    if (!isObject(ruleSet) || !isInt(ruleSet.ruleSetId) || !isInt(ruleSet.version)) return null;
    rs = { ruleSetId: ruleSet.ruleSetId, version: ruleSet.version };
  }
  const list = parseList(messages, parseChatMessage);
  return list === null ? null : { ai: ai as ChatDto["ai"], ruleSet: rs, messages: list };
}

function parseEntry(x: unknown): DraftEntryDto | null {
  if (!isObject(x)) return null;
  const { id, date, logTicket, workRef, durationMinutes, description, ticketSource, fromAi } = x;
  if (!isInt(id) || !isDay(date) || !isStrOrNull(logTicket) || !isStrOrNull(workRef) || !isIntOrNull(durationMinutes)) return null;
  if (typeof description !== "string" || !isSource(ticketSource) || typeof fromAi !== "boolean") return null;
  if ([x.dateGuessed, x.held, x.uncertain].some((v) => v !== undefined && v !== true)) return null;
  if (x.issueUrl !== undefined && (typeof x.issueUrl !== "string" || !/^https?:\/\//.test(x.issueUrl))) return null;
  if (x.uncertainTicket !== undefined && typeof x.uncertainTicket !== "string") return null;
  const marks = { ...(x.dateGuessed === true ? { dateGuessed: true as const } : {}), ...marksOf({ held: x.held === true, uncertain: x.uncertain === true, uncertainTicket: x.uncertainTicket as string | undefined }), ...(typeof x.issueUrl === "string" ? { issueUrl: x.issueUrl } : {}) };
  return { id, date, logTicket, workRef, durationMinutes, description, ticketSource, fromAi, ...marks };
}

/** JSON thô của nháp một ngày (`GET /drafts` 200, `PUT /drafts/:date` 200) → `DraftDayDto`; sai dạng → `null`. */
export function parseDraftDay(json: unknown): DraftDayDto | null {
  if (!isObject(json)) return null;
  const { date, today, version, entries } = json;
  if (!isDay(date) || !isDay(today) || !isInt(version) || version < 0) return null;
  const list = parseList(entries, parseEntry);
  return list === null ? null : { date, today, version, entries: list };
}

const errorOf = (json: unknown): string | null => (isObject(json) && typeof json.error === "string" ? json.error : null);

/** Phản hồi `GET /drafts` → kết quả (thuần, có test). */
export function draftDayReadOf(r: { readonly status: number; readonly json: unknown } | null): DraftDayRead {
  if (r === null) return { kind: "app_error" };
  if (r.status === 200) {
    const day = parseDraftDay(r.json);
    return day === null ? { kind: "app_error" } : { kind: "ok", day };
  }
  if (r.status === 400 && errorOf(r.json) === "invalid_date") return { kind: "invalid_date" };
  return { kind: "app_error" };
}

/** Phản hồi `PUT /drafts/:date` → kết quả (thuần, có test). */
export function saveDraftOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): SaveDraftOutcome {
  if (r === null) return { kind: "app_error" };
  const error = errorOf(r.json);
  if (r.status === 200 && isObject(r.json) && typeof r.json.changed === "boolean") {
    const day = parseDraftDay(r.json);
    return day === null ? { kind: "app_error" } : { kind: "ok", changed: r.json.changed, day };
  }
  if (r.status === 400 && error === "invalid_date") return { kind: "invalid_date" };
  if (r.status === 400 && error === "invalid_draft" && isObject(r.json)) {
    const issues = parseList(r.json.issues, (x) => (isObject(x) && typeof x.path === "string" && typeof x.code === "string" ? { path: x.path, code: x.code } : null));
    return issues === null ? { kind: "app_error" } : { kind: "invalid_draft", issues };
  }
  if (r.status === 409 && error === "version_conflict" && isObject(r.json)) {
    const current = r.json.current;
    return { kind: "version_conflict", version: isObject(current) && isInt(current.version) ? current.version : null };
  }
  if (r.status === 409 && error === "batch_in_progress") return { kind: "batch_in_progress" };
  return { kind: "app_error" };
}

const APP_ERROR: TurnOutcome = { ok: false, failure: { error: "app_error" } };

/** Phản hồi `POST /chat/messages` → kết quả (thuần, có test). Mã lạ, `invalid_input`, lỗi mạng (`null`), thân hỏng → `app_error`. */
export function turnOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): TurnOutcome {
  if (r === null || !isObject(r.json)) return APP_ERROR;
  const j = r.json;
  if (r.status === 200) {
    const messages = parseList(j.messages, parseChatMessage);
    const changedDates = parseList(j.changedDates, (x) => (isDay(x) ? x : null));
    if (messages === null || changedDates === null || (j.focusDate !== null && !isDay(j.focusDate))) return APP_ERROR;
    return { ok: true, messages, focusDate: j.focusDate as string | null, changedDates };
  }
  const fail = (failure: TurnError): TurnOutcome => ({ ok: false, failure });
  switch (j.error) {
    case "message_too_long":
      return r.status === 400 && isInt(j.max) ? fail({ error: "message_too_long", max: j.max }) : APP_ERROR;
    case "invalid_date":
      return r.status === 400 ? fail({ error: "invalid_date" }) : APP_ERROR;
    case "turn_in_progress":
    case "draft_changed":
    case "batch_in_progress":
      return r.status === 409 ? fail({ error: j.error }) : APP_ERROR;
    case "ai_unavailable":
      return r.status === 409 && typeof j.reason === "string" && CREDENTIAL_REASONS.includes(j.reason) ? fail({ error: "ai_unavailable", reason: j.reason as CredentialReason }) : APP_ERROR;
    case "future_date": {
      const dates = parseList(j.dates, (x) => (isDay(x) ? x : null));
      return r.status === 422 && dates !== null ? fail({ error: "future_date", dates }) : APP_ERROR;
    }
    case "too_many_entries":
      return r.status === 422 && isDay(j.date) && isInt(j.max) ? fail({ error: "too_many_entries", date: j.date, max: j.max }) : APP_ERROR;
    case "ai_failed":
      return r.status === 502 && typeof j.reason === "string" && AI_FAIL_REASONS.includes(j.reason) ? fail({ error: "ai_failed", reason: j.reason as AiFailReason }) : APP_ERROR;
    default:
      return APP_ERROR;
  }
}

async function call(url: string, init: RequestInit, signal?: AbortSignal): Promise<{ status: number; json: unknown } | null> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store", ...(signal ? { signal } : {}) });
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
  return { status: res.status, json: await res.json().catch(() => null) };
}

const JSON_HEADERS = { accept: "application/json", "content-type": "application/json" };

/** `GET /chat`: ném khi lỗi (query hiện trạng thái `error` + Thử lại). */
export async function fetchChat(signal?: AbortSignal): Promise<ChatDto> {
  const r = await call(`${BASE}/chat`, { headers: { accept: "application/json" } }, signal);
  const chat = r !== null && r.status === 200 ? parseChat(r.json) : null;
  if (chat === null) throw new Error("chat load failed");
  return chat;
}

export async function sendChatMessage(text: string, boardDate: string): Promise<TurnOutcome> {
  return turnOutcomeOf(await call(`${BASE}/chat/messages`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ text, boardDate }) }));
}

/** `POST /chat/new` → `true` khi 200 `{ messages: [] }`. */
export async function startNewChat(): Promise<boolean> {
  const r = await call(`${BASE}/chat/new`, { method: "POST", headers: JSON_HEADERS, body: "{}" });
  return r !== null && r.status === 200;
}

export async function fetchDraftDay(date: string, signal?: AbortSignal): Promise<DraftDayRead> {
  return draftDayReadOf(await call(`${BASE}/drafts?date=${encodeURIComponent(date)}`, { headers: { accept: "application/json" } }, signal));
}

export async function saveDraftDay(date: string, payload: DraftDayPayload, signal?: AbortSignal): Promise<SaveDraftOutcome> {
  return saveDraftOutcomeOf(await call(`${BASE}/drafts/${encodeURIComponent(date)}`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(payload) }, signal));
}

// ---- 096: xem trước và log lô lên Jira (`GET /log-batch/preview`, `POST /log-batch`, D-12) ----

export type LogBlock = "future_date" | "ticket_missing" | "duration_missing" | "description_missing" | "ticket_not_found" | "ticket_forbidden";
export type LogWarning = "outside_rules" | "ticket_from_ai_outside" | "possible_duplicate" | "time_overlap";
/** 097 D-4: tiêu chí khớp và nguồn của worklog đã có mà dòng có thể trùng. */
export type DuplicateMatch = "duration" | "description";
export type DuplicateSource = "tool" | "jira";
export type DuplicateCheck = "checked" | "unavailable";

/** Worklog đã có mà dòng nháp có thể trùng (097 D-4): không địa chỉ Jira, không comment. */
export interface DuplicateDto {
  readonly worklogId: string;
  /** `HH:mm` giờ VN (server tính). */
  readonly startTime: string;
  readonly timeSpentSeconds: number;
  readonly source: DuplicateSource;
  readonly match: readonly DuplicateMatch[];
}
export type LogLineStatus = "logged" | "failed" | "uncertain" | "not_attempted";
export type LogVerifyWarning = "check_day" | "check_author";
export type LogLineErrorKind = "rejected" | "forbidden" | "not_found" | "unauthorized" | "unreachable" | "redirect" | "http" | "not_jira" | "storage";
export type LogBatchStopped = "unauthorized" | "unreachable" | "uncertain" | "deadline" | "storage";

export interface LogLineCheckDto {
  readonly entryId: number;
  readonly date: string;
  readonly logTicket: string | null;
  readonly workRef: string | null;
  readonly durationMinutes: number | null;
  readonly description: string;
  readonly ticketSource: TicketSource | null;
  readonly issueSummary: string | null;
  /** 192 AC-30: giờ bắt đầu app sẽ ghi, `HH:mm` giờ VN; dòng bị chặn → `null`. */
  readonly startTime: string | null;
  readonly blocks: readonly LogBlock[];
  readonly warnings: readonly LogWarning[];
  /** 097: luôn có, tối đa 3 mục, thứ tự server. */
  readonly duplicates: readonly DuplicateDto[];
  /** 202: chỉ có khi ngày của dòng đang là ngày đoán. */
  readonly dateGuessed?: true;
  /** 206: chưa rõ dòng đã lên Jira chưa. */
  readonly uncertain?: true;
  /** (205) Dòng đang giữ lại: log tay vẫn ghi, hộp chỉ gắn nhãn nhắc. */
  readonly held?: true;
  /** (206) Ticket đã gửi của dòng chưa rõ; thiếu thì dùng `logTicket`. */
  readonly uncertainTicket?: string;
}

export interface LogPreviewDayDto {
  readonly date: string;
  readonly version: number;
  readonly loggableMinutes: number;
  readonly loggableLines: number;
  readonly blockedLines: number;
}

export interface LogBatchPreviewDto {
  readonly today: string;
  readonly days: readonly LogPreviewDayDto[];
  readonly lines: readonly LogLineCheckDto[];
  readonly tickets: ReadonlyArray<{ readonly ticket: string; readonly summary: string | null; readonly lines: number; readonly minutes: number }>;
  readonly loggableLines: number;
  readonly blockedLines: number;
  readonly maxLines: number;
  /** 097: `unavailable` = không đọc được worklog đã có (không chặn). */
  readonly duplicateCheck: DuplicateCheck;
}

/** Lỗi kiểm Jira (`jira_check_failed`, `identity_check_failed`): chỉ mã, không câu Jira. */
export interface JiraCheckDto {
  readonly kind: string;
  readonly status?: number;
  readonly reason?: string;
}

export interface LogLineErrorDto {
  readonly kind: LogLineErrorKind;
  readonly status?: number;
  readonly reason?: string;
  /** Câu Jira đã làm sạch (server): hiện chữ thuần. */
  readonly messages?: readonly string[];
}

export interface LogLineResultDto {
  readonly entryId: number;
  readonly date: string;
  readonly logTicket: string;
  readonly status: LogLineStatus;
  readonly worklogId?: string;
  readonly issueUrl?: string;
  readonly warnings?: readonly LogVerifyWarning[];
  readonly error?: LogLineErrorDto;
}

export interface LogBatchResultDto {
  readonly results: readonly LogLineResultDto[];
  readonly stopped: LogBatchStopped | null;
  readonly days: ReadonlyArray<{ readonly date: string; readonly version: number }>;
}

/** Thân `POST /log-batch`. */
export interface LogBatchPayload {
  readonly days: ReadonlyArray<{ readonly date: string; readonly version: number }>;
  readonly entryIds: readonly number[];
  /** Giờ bắt đầu người dùng đã thấy ở hộp: server ghi đúng giờ này. */
  readonly starts: ReadonlyArray<{ readonly entryId: number; readonly startTime: string }>;
}

export type PreviewFailure =
  | { readonly error: "invalid_date" | "jira_url_not_set" | "not_connected" | "needs_reentry" | "app_error" }
  | { readonly error: "too_many_tickets"; readonly max: number }
  | { readonly error: "jira_check_failed"; readonly check: JiraCheckDto };

export type PreviewRead = { readonly ok: true; readonly preview: LogBatchPreviewDto } | { readonly ok: false; readonly failure: PreviewFailure };

export type BatchFailure =
  | { readonly error: "batch_in_progress" | "jira_url_not_set" | "not_connected" | "app_error" }
  | { readonly error: "needs_reentry"; readonly reason?: "identity_changed" }
  | { readonly error: "draft_changed"; readonly dates: readonly string[] }
  | { readonly error: "too_many_lines"; readonly max: number }
  | { readonly error: "lines_blocked"; readonly entryIds: readonly number[] }
  | { readonly error: "identity_check_failed"; readonly check: JiraCheckDto };

export type BatchOutcome = { readonly ok: true; readonly result: LogBatchResultDto } | { readonly ok: false; readonly failure: BatchFailure };

export const logBatchPreviewQueryKey = (dates: readonly string[]) => ["worklog-assistant", "log-batch-preview", dates.join(",")] as const;

const BLOCKS: readonly string[] = ["future_date", "ticket_missing", "duration_missing", "description_missing", "ticket_not_found", "ticket_forbidden"];
const WARNINGS: readonly string[] = ["outside_rules", "ticket_from_ai_outside", "possible_duplicate", "time_overlap"];
const DUPLICATE_MATCHES: readonly string[] = ["duration", "description"];
const DUPLICATE_SOURCES: readonly string[] = ["tool", "jira"];
const DUPLICATE_CHECKS: readonly string[] = ["checked", "unavailable"];
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const LINE_STATUSES: readonly string[] = ["logged", "failed", "uncertain", "not_attempted"];
const VERIFY_WARNINGS: readonly string[] = ["check_day", "check_author"];
const ERROR_KINDS: readonly string[] = ["rejected", "forbidden", "not_found", "unauthorized", "unreachable", "redirect", "http", "not_jira", "storage"];
const STOPPED: readonly string[] = ["unauthorized", "unreachable", "uncertain", "deadline", "storage"];
const isCount = (x: unknown): x is number => isInt(x) && x >= 0;
const codesOf = <T extends string>(x: unknown, allowed: readonly string[]): T[] | null => parseList(x, (c) => (typeof c === "string" && allowed.includes(c) ? (c as T) : null));

function parseDuplicate(x: unknown): DuplicateDto | null {
  if (!isObject(x)) return null;
  const { worklogId, startTime, timeSpentSeconds, source } = x;
  if (typeof worklogId !== "string" || worklogId === "" || typeof startTime !== "string" || !HH_MM.test(startTime) || !isCount(timeSpentSeconds)) return null;
  if (typeof source !== "string" || !DUPLICATE_SOURCES.includes(source)) return null;
  const match = codesOf<DuplicateMatch>(x.match, DUPLICATE_MATCHES);
  if (match === null || match.length === 0 || new Set(match).size !== match.length) return null;
  return { worklogId, startTime, timeSpentSeconds, source: source as DuplicateSource, match };
}

function parseCheckLine(x: unknown): LogLineCheckDto | null {
  if (!isObject(x)) return null;
  const { entryId, date, logTicket, workRef, durationMinutes, description, ticketSource, issueSummary, startTime } = x;
  if (!isInt(entryId) || !isDay(date) || !isStrOrNull(logTicket) || !isStrOrNull(workRef) || !isIntOrNull(durationMinutes)) return null;
  if (typeof description !== "string" || !isSource(ticketSource) || !isStrOrNull(issueSummary)) return null;
  if (startTime !== null && (typeof startTime !== "string" || !HH_MM.test(startTime))) return null;
  const blocks = codesOf<LogBlock>(x.blocks, BLOCKS);
  const warnings = codesOf<LogWarning>(x.warnings, WARNINGS);
  const duplicates = parseList(x.duplicates, parseDuplicate);
  if (blocks === null || warnings === null || duplicates === null) return null;
  if ([x.dateGuessed, x.held, x.uncertain].some((v) => v !== undefined && v !== true)) return null;
  if (x.uncertainTicket !== undefined && typeof x.uncertainTicket !== "string") return null;
  return { ...(x.uncertain === true ? { uncertain: true as const } : {}), ...(typeof x.uncertainTicket === "string" ? { uncertainTicket: x.uncertainTicket } : {}), entryId, date, logTicket, workRef, durationMinutes, description, ticketSource, issueSummary, startTime, blocks, warnings, duplicates, ...(x.dateGuessed === true ? { dateGuessed: true as const } : {}), ...(x.held === true ? { held: true as const } : {}) };
}

function parsePreviewDay(x: unknown): LogPreviewDayDto | null {
  if (!isObject(x)) return null;
  const { date, version, loggableMinutes, loggableLines, blockedLines } = x;
  if (!isDay(date) || !isCount(version) || !isCount(loggableMinutes) || !isCount(loggableLines) || !isCount(blockedLines)) return null;
  return { date, version, loggableMinutes, loggableLines, blockedLines };
}

/** JSON thô của `GET /log-batch/preview` 200 → DTO; sai dạng → `null`. */
export function parseLogBatchPreview(json: unknown): LogBatchPreviewDto | null {
  if (!isObject(json) || !isDay(json.today) || !isCount(json.loggableLines) || !isCount(json.blockedLines) || !isCount(json.maxLines)) return null;
  const duplicateCheck = json.duplicateCheck;
  if (typeof duplicateCheck !== "string" || !DUPLICATE_CHECKS.includes(duplicateCheck)) return null;
  const days = parseList(json.days, parsePreviewDay);
  const lines = parseList(json.lines, parseCheckLine);
  const tickets = parseList(json.tickets, (t) =>
    isObject(t) && typeof t.ticket === "string" && isStrOrNull(t.summary) && isCount(t.lines) && isCount(t.minutes) ? { ticket: t.ticket, summary: t.summary, lines: t.lines, minutes: t.minutes } : null,
  );
  if (days === null || lines === null || tickets === null) return null;
  return {
    today: json.today,
    days,
    lines,
    tickets,
    loggableLines: json.loggableLines,
    blockedLines: json.blockedLines,
    maxLines: json.maxLines,
    duplicateCheck: duplicateCheck as DuplicateCheck,
  };
}

function parseCheck(x: unknown): JiraCheckDto | null {
  if (!isObject(x) || typeof x.kind !== "string") return null;
  if (x.status !== undefined && !isInt(x.status)) return null;
  if (x.reason !== undefined && typeof x.reason !== "string") return null;
  return { kind: x.kind, ...(x.status !== undefined ? { status: x.status as number } : {}), ...(x.reason !== undefined ? { reason: x.reason as string } : {}) };
}

export function parseLineError(x: unknown): LogLineErrorDto | null {
  if (!isObject(x) || typeof x.kind !== "string" || !ERROR_KINDS.includes(x.kind)) return null;
  if (x.status !== undefined && !isInt(x.status)) return null;
  if (x.reason !== undefined && typeof x.reason !== "string") return null;
  const messages = x.messages === undefined ? undefined : parseList(x.messages, (m) => (typeof m === "string" ? m : null));
  if (messages === null) return null;
  return {
    kind: x.kind as LogLineErrorKind,
    ...(x.status !== undefined ? { status: x.status as number } : {}),
    ...(x.reason !== undefined ? { reason: x.reason as string } : {}),
    ...(messages !== undefined ? { messages } : {}),
  };
}

function parseLineResult(x: unknown): LogLineResultDto | null {
  if (!isObject(x)) return null;
  const { entryId, date, logTicket, status, worklogId, issueUrl } = x;
  if (!isInt(entryId) || !isDay(date) || typeof logTicket !== "string" || typeof status !== "string" || !LINE_STATUSES.includes(status)) return null;
  if (worklogId !== undefined && typeof worklogId !== "string") return null;
  // Link issue mở tab mới: chỉ nhận http(s) (server dựng `<địa chỉ Jira>/browse/<KEY>`).
  if (issueUrl !== undefined && (typeof issueUrl !== "string" || !/^https?:\/\//.test(issueUrl))) return null;
  const warnings = x.warnings === undefined ? undefined : codesOf<LogVerifyWarning>(x.warnings, VERIFY_WARNINGS);
  if (warnings === null) return null;
  const error = x.error === undefined ? undefined : parseLineError(x.error);
  if (error === null) return null;
  return {
    entryId,
    date,
    logTicket,
    status: status as LogLineStatus,
    ...(worklogId !== undefined ? { worklogId } : {}),
    ...(issueUrl !== undefined ? { issueUrl } : {}),
    ...(warnings !== undefined ? { warnings } : {}),
    ...(error !== undefined ? { error } : {}),
  };
}

/** JSON thô của `POST /log-batch` 200 → DTO; sai dạng → `null`. */
export function parseLogBatchResult(json: unknown): LogBatchResultDto | null {
  if (!isObject(json)) return null;
  const stopped = json.stopped;
  if (stopped !== null && (typeof stopped !== "string" || !STOPPED.includes(stopped))) return null;
  const results = parseList(json.results, parseLineResult);
  const days = parseList(json.days, (d) => (isObject(d) && isDay(d.date) && isCount(d.version) ? { date: d.date, version: d.version } : null));
  if (results === null || days === null) return null;
  return { results, stopped: stopped as LogBatchStopped | null, days };
}

const PREVIEW_APP_ERROR: PreviewRead = { ok: false, failure: { error: "app_error" } };

/** Phản hồi `GET /log-batch/preview` → kết quả (thuần, có test). Mã lạ, `invalid_input`, lỗi mạng, thân hỏng → `app_error`. */
export function previewReadOf(r: { readonly status: number; readonly json: unknown } | null): PreviewRead {
  if (r === null) return PREVIEW_APP_ERROR;
  if (r.status === 200) {
    const preview = parseLogBatchPreview(r.json);
    return preview === null ? PREVIEW_APP_ERROR : { ok: true, preview };
  }
  if (!isObject(r.json)) return PREVIEW_APP_ERROR;
  const j = r.json;
  const fail = (failure: PreviewFailure): PreviewRead => ({ ok: false, failure });
  switch (j.error) {
    case "invalid_date":
      return r.status === 400 ? fail({ error: "invalid_date" }) : PREVIEW_APP_ERROR;
    case "jira_url_not_set":
    case "not_connected":
    case "needs_reentry":
      return r.status === 409 ? fail({ error: j.error }) : PREVIEW_APP_ERROR;
    case "too_many_tickets":
      return r.status === 422 && isInt(j.max) ? fail({ error: "too_many_tickets", max: j.max }) : PREVIEW_APP_ERROR;
    case "jira_check_failed": {
      const check = parseCheck(j.check);
      return r.status === 422 && check !== null ? fail({ error: "jira_check_failed", check }) : PREVIEW_APP_ERROR;
    }
    default:
      return PREVIEW_APP_ERROR;
  }
}

const BATCH_APP_ERROR: BatchOutcome = { ok: false, failure: { error: "app_error" } };

/** Phản hồi `POST /log-batch` → kết quả (thuần, có test). `invalid_input`/`invalid_date`, mã lạ, lỗi mạng, thân hỏng → `app_error`. */
export function batchOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): BatchOutcome {
  if (r === null) return BATCH_APP_ERROR;
  if (r.status === 200) {
    const result = parseLogBatchResult(r.json);
    return result === null ? BATCH_APP_ERROR : { ok: true, result };
  }
  if (!isObject(r.json)) return BATCH_APP_ERROR;
  const j = r.json;
  const fail = (failure: BatchFailure): BatchOutcome => ({ ok: false, failure });
  switch (j.error) {
    case "batch_in_progress":
    case "jira_url_not_set":
    case "not_connected":
      return r.status === 409 ? fail({ error: j.error }) : BATCH_APP_ERROR;
    case "needs_reentry":
      return r.status === 409 ? fail(j.reason === "identity_changed" ? { error: "needs_reentry", reason: "identity_changed" } : { error: "needs_reentry" }) : BATCH_APP_ERROR;
    case "draft_changed": {
      const dates = parseList(j.dates, (x) => (isDay(x) ? x : null));
      return r.status === 409 && dates !== null ? fail({ error: "draft_changed", dates }) : BATCH_APP_ERROR;
    }
    case "too_many_lines":
      return r.status === 422 && isInt(j.max) ? fail({ error: "too_many_lines", max: j.max }) : BATCH_APP_ERROR;
    case "lines_blocked": {
      const entryIds = parseList(j.entryIds, (x) => (isInt(x) ? x : null));
      return r.status === 422 && entryIds !== null ? fail({ error: "lines_blocked", entryIds }) : BATCH_APP_ERROR;
    }
    case "identity_check_failed": {
      const check = parseCheck(j.check);
      return r.status === 422 && check !== null ? fail({ error: "identity_check_failed", check }) : BATCH_APP_ERROR;
    }
    default:
      return BATCH_APP_ERROR;
  }
}

/** `GET /log-batch/preview?dates=` (một tham số, ngày cách nhau dấu phẩy). Không ném (trừ khi bị huỷ). */
export async function fetchLogBatchPreview(dates: readonly string[], signal?: AbortSignal): Promise<PreviewRead> {
  return previewReadOf(await call(`${BASE}/log-batch/preview?dates=${dates.map(encodeURIComponent).join(",")}`, { headers: { accept: "application/json" } }, signal));
}

/** `POST /log-batch`: không truyền signal (lô đã gửi thì server chạy hết). Không ném. */
export async function postLogBatch(payload: LogBatchPayload): Promise<BatchOutcome> {
  return batchOutcomeOf(await call(`${BASE}/log-batch`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload) }));
}

// ---- 203: chuyển ngày dòng nháp (`POST /drafts/move`, 202) ----

export interface MovePayload {
  readonly fromDate: string;
  readonly toDate: string;
  readonly entryIds: readonly number[];
}

/** `app_error` = mã lạ, thân hỏng hay không có trả lời: không biết dòng đã chuyển chưa. */
export type MoveFailure = { readonly error: "draft_changed" | "batch_in_progress" | "app_error" } | { readonly error: "too_many_entries"; readonly max: number };

export type MoveOutcome = { readonly ok: true; readonly changedDates: readonly string[] } | { readonly ok: false; readonly failure: MoveFailure };

export function moveOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): MoveOutcome {
  const unknown: MoveOutcome = { ok: false, failure: { error: "app_error" } };
  if (r === null || !isObject(r.json)) return unknown;
  const j = r.json;
  if (r.status === 200) {
    const changedDates = parseList(j.changedDates, (x) => (isDay(x) ? x : null));
    return changedDates === null ? unknown : { ok: true, changedDates };
  }
  if (r.status === 409 && (j.error === "draft_changed" || j.error === "batch_in_progress")) return { ok: false, failure: { error: j.error } };
  if (r.status === 422 && j.error === "too_many_entries" && isInt(j.max)) return { ok: false, failure: { error: "too_many_entries", max: j.max } };
  return unknown;
}

export async function postMoveDrafts(payload: MovePayload): Promise<MoveOutcome> {
  return moveOutcomeOf(await call(`${BASE}/drafts/move`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload) }));
}

// ---- 201: tiêu đề ticket của bảng nháp (`GET /ticket-titles`) ----

export interface TicketTitleDto {
  readonly key: string;
  readonly status: "ok" | "not_found" | "forbidden" | "unchecked";
  readonly summary: string | null;
}

/** `blocked` = 409 (chưa có địa chỉ, chưa kết nối, token hỏng); `failed` = không có trả lời dùng được. */
export type TicketTitlesOutcome =
  | { readonly kind: "ok"; readonly tickets: readonly TicketTitleDto[]; readonly stopped: boolean }
  | { readonly kind: "blocked"; readonly reason: "jira_url_not_set" | "not_connected" | "needs_reentry" }
  | { readonly kind: "failed" };

const TITLE_STATUSES: readonly string[] = ["ok", "not_found", "forbidden", "unchecked"];

function parseTitle(x: unknown): TicketTitleDto | null {
  if (!isObject(x) || typeof x.key !== "string" || typeof x.status !== "string" || !TITLE_STATUSES.includes(x.status) || !isStrOrNull(x.summary)) return null;
  return { key: x.key, status: x.status as TicketTitleDto["status"], summary: x.summary };
}

export function ticketTitlesOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): TicketTitlesOutcome {
  if (r === null || !isObject(r.json)) return { kind: "failed" };
  if (r.status === 409) {
    const error = r.json.error;
    return error === "jira_url_not_set" || error === "not_connected" || error === "needs_reentry" ? { kind: "blocked", reason: error } : { kind: "failed" };
  }
  if (r.status !== 200) return { kind: "failed" };
  const tickets = parseList(r.json.tickets, parseTitle);
  return tickets === null ? { kind: "failed" } : { kind: "ok", tickets, stopped: r.json.stopped !== null && r.json.stopped !== undefined };
}

export async function fetchTicketTitles(keys: readonly string[], signal: AbortSignal): Promise<TicketTitlesOutcome> {
  return ticketTitlesOutcomeOf(await call(`${BASE}/ticket-titles?keys=${keys.map(encodeURIComponent).join(",")}`, { headers: { accept: "application/json" } }, signal));
}

// ---- 206: "Chưa có, giữ để log" (`POST /drafts/confirm-not-logged`) ----

export type ConfirmNotLoggedOutcome = "ok" | "batch" | "changed" | "failed";

export function confirmOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): ConfirmNotLoggedOutcome {
  if (r === null) return "failed";
  if (r.status === 200) return "ok";
  if (r.status !== 409) return "failed";
  return isObject(r.json) && r.json.error === "batch_in_progress" ? "batch" : "changed";
}

export async function postConfirmNotLogged(date: string, entryIds: readonly number[]): Promise<ConfirmNotLoggedOutcome> {
  try {
    const res = await fetch("/api/worklog-assistant/drafts/confirm-not-logged", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date, entryIds }) });
    return confirmOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return "failed";
  }
}
