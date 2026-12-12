/**
 * DTO + gọi API chat soạn nháp và nháp theo ngày (095 D-11; khai báo lại, web không import server). Ngày, giờ tin và "hôm nay" do server
 * tính theo giờ VN: web hiển thị nguyên văn. Mọi hàm gọi không ném (trừ khi bị huỷ bằng `signal`): lỗi mạng / thân sai dạng → `app_error`.
 */

export type CredentialReason = "key_not_set" | "key_needs_reentry" | "base_url_not_set" | "base_url_needs_reentry";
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
}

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
  | { readonly kind: "app_error" };

export type TurnError =
  | { readonly error: "message_too_long"; readonly max: number }
  | { readonly error: "invalid_date" }
  | { readonly error: "turn_in_progress" }
  | { readonly error: "draft_changed" }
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
const CREDENTIAL_REASONS: readonly string[] = ["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry"];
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
  const { date, startTime, issueKey, issueSummary, seconds, issueUrl } = x;
  if (!isDay(date) || typeof startTime !== "string" || !/^\d{2}:\d{2}$/.test(startTime) || typeof issueKey !== "string" || !isStrOrNull(issueSummary)) return null;
  // Link ticket mở tab mới: chỉ nhận http(s) (server dựng `<địa chỉ Jira>/browse/<KEY>`).
  if (!isInt(seconds) || typeof issueUrl !== "string" || !/^https?:\/\//.test(issueUrl)) return null;
  return { date, startTime, issueKey, issueSummary, seconds, issueUrl };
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
  return { id, date, logTicket, workRef, durationMinutes, description, ticketSource, fromAi };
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

export async function saveDraftDay(date: string, payload: DraftDayPayload): Promise<SaveDraftOutcome> {
  return saveDraftOutcomeOf(await call(`${BASE}/drafts/${encodeURIComponent(date)}`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(payload) }));
}
