import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/**
 * DTO và lời gọi của "Tự log" (205; khai báo lại, web không import server). Lịch chỉ đọc DB nên query của nó được bật và nằm trong chủ đề
 * `worklog-assistant.reminder`. Nhìn trước có thể đọc Jira (`check`) nên **không** phải query: `preview-session.ts` giữ thứ tự gọi.
 */

export type AutoLogWhen = "same_day" | "next_workday";

export interface AutoLogDay {
  /** 1 (T2) … 7 (CN). */
  readonly weekday: number;
  readonly time: string;
  readonly when: AutoLogWhen;
}

export type AutoLogConnection = "connected" | "jira_url_not_set" | "not_connected" | "needs_reentry";

export interface AutoLogScheduleDto {
  readonly today: string;
  readonly now: string;
  readonly enabled: boolean;
  readonly everEnabled: boolean;
  readonly days: readonly AutoLogDay[];
  readonly thresholdMinutes: number;
  readonly connection: AutoLogConnection;
  readonly next: { readonly at: string; readonly dates: readonly string[] } | null;
  readonly hintAvailable: boolean;
}

export const AUTO_LOG_STATES = [
  "off",
  "weekday_off",
  "passed",
  "connection_lost",
  "empty",
  "no_rules",
  "all_held",
  "no_clean_line",
  "unchecked",
  "below_threshold",
  "ready",
  // 206: ngày đã tới giờ.
  "waiting_idle",
  "running",
  "retrying",
  "done",
] as const;
export type AutoLogState = (typeof AUTO_LOG_STATES)[number];

/** Phần kết quả (206) mà bảng nháp dùng cho một câu. */
export interface AutoLogResultDto {
  readonly outcome: string;
  readonly dueAt: string;
  readonly ranAt: string;
  readonly late: boolean;
  readonly loggedLines: number;
  readonly loggedMinutes: number;
  readonly leftLines: number;
  readonly uncertainLines: number;
  readonly checkLines: number;
  readonly missingMinutes: number | null;
  readonly stopped: string | null;
  readonly undoneLines: number;
}

export interface AutoLogPreviewDto {
  readonly date: string;
  readonly today: string;
  readonly now: string;
  readonly version: number;
  readonly state: AutoLogState;
  readonly at: string | null;
  readonly thresholdMinutes: number | null;
  readonly loggedMinutes: number | null;
  readonly cleanMinutes: number;
  readonly missingMinutes: number | null;
  readonly cleanLines: number;
  readonly totalLines: number;
  readonly lines: ReadonlyArray<{ readonly entryId: number; readonly reasons: readonly string[] }>;
  readonly retryAt?: string;
  readonly plannedLines?: number;
  readonly result?: AutoLogResultDto;
}

export const autoLogScheduleQueryKey = ["worklog-assistant", "auto-log-schedule"] as const;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isDate = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isAt = (x: unknown): x is string => typeof x === "string" && !Number.isNaN(Date.parse(x));
const isCount = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const isCountOrNull = (x: unknown): x is number | null => x === null || isCount(x);
const CONNECTIONS: readonly unknown[] = ["connected", "jira_url_not_set", "not_connected", "needs_reentry"];

function parseDay(x: unknown): AutoLogDay | null {
  if (!isObject(x)) return null;
  const { weekday, time, when } = x;
  if (!isCount(weekday) || weekday < 1 || weekday > 7 || typeof time !== "string" || !/^\d{2}:\d{2}$/.test(time)) return null;
  return when === "same_day" || when === "next_workday" ? { weekday, time, when } : null;
}

export function parseSchedule(json: unknown): AutoLogScheduleDto | null {
  if (!isObject(json)) return null;
  const { today, now, enabled, everEnabled, days, thresholdMinutes, connection, next, hintAvailable } = json;
  if (!isDate(today) || !isAt(now) || typeof enabled !== "boolean" || typeof everEnabled !== "boolean" || typeof hintAvailable !== "boolean") return null;
  if (!Array.isArray(days) || !isCount(thresholdMinutes) || !CONNECTIONS.includes(connection)) return null;
  const list = days.map(parseDay);
  if (list.includes(null)) return null;
  if (next !== null && !(isObject(next) && isAt(next.at) && Array.isArray(next.dates) && next.dates.every(isDate))) return null;
  return {
    today,
    now,
    enabled,
    everEnabled,
    days: list as AutoLogDay[],
    thresholdMinutes,
    connection: connection as AutoLogConnection,
    next: next as AutoLogScheduleDto["next"],
    hintAvailable,
  };
}

function parseResult(x: unknown): AutoLogResultDto | null {
  if (!isObject(x)) return null;
  const { outcome, dueAt, ranAt, late, loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped, undo } = x;
  if (typeof outcome !== "string" || !isAt(dueAt) || !isAt(ranAt) || typeof late !== "boolean" || !isCountOrNull(missingMinutes)) return null;
  if (!isCount(loggedLines) || !isCount(loggedMinutes) || !isCount(leftLines) || !isCount(uncertainLines) || !isCount(checkLines)) return null;
  const undoneLines = isObject(undo) && isCount(undo.undoneLines) ? undo.undoneLines : 0;
  return { outcome, dueAt, ranAt, late, loggedLines, loggedMinutes, leftLines, uncertainLines, checkLines, missingMinutes, stopped: typeof stopped === "string" ? stopped : null, undoneLines };
}

export function parsePreview(json: unknown): AutoLogPreviewDto | null {
  if (!isObject(json)) return null;
  const { date, today, now, version, state, at, thresholdMinutes, loggedMinutes, cleanMinutes, missingMinutes, cleanLines, totalLines, lines, retryAt, plannedLines, result } = json;
  if (!isDate(date) || !isDate(today) || !isAt(now) || !isCount(version) || !(AUTO_LOG_STATES as readonly unknown[]).includes(state)) return null;
  if (!(at === null || isAt(at)) || !isCountOrNull(thresholdMinutes) || !isCountOrNull(loggedMinutes) || !isCountOrNull(missingMinutes)) return null;
  if (!isCount(cleanMinutes) || !isCount(cleanLines) || !isCount(totalLines) || !Array.isArray(lines)) return null;
  if (!lines.every((l) => isObject(l) && isCount(l.entryId) && Array.isArray(l.reasons) && l.reasons.every((r) => typeof r === "string"))) return null;
  const parsed = result === undefined ? undefined : parseResult(result);
  if (parsed === null) return null;
  return {
    date,
    today,
    now,
    version,
    state: state as AutoLogState,
    at,
    thresholdMinutes,
    loggedMinutes,
    cleanMinutes,
    missingMinutes,
    cleanLines,
    totalLines,
    lines: lines as AutoLogPreviewDto["lines"],
    ...(isAt(retryAt) ? { retryAt } : {}),
    ...(isCount(plannedLines) ? { plannedLines } : {}),
    ...(parsed === undefined ? {} : { result: parsed }),
  };
}

const BASE = "/api/worklog-assistant";

export const loadAutoLogSchedule = (signal: AbortSignal): Promise<FetchResult<AutoLogScheduleDto | null>> => getJson(`${BASE}/auto-log/schedule`, signal, parseSchedule);

export type AutoLogCheck = "none" | "missing" | "fresh";

/** `null` = không đọc được (lỗi mạng, khác 200, thân hỏng, bị huỷ). Không bao giờ ném. */
export async function fetchAutoLogPreview(date: string, check: AutoLogCheck, signal: AbortSignal): Promise<AutoLogPreviewDto | null> {
  try {
    const query = `date=${encodeURIComponent(date)}${check === "none" ? "" : `&check=${check}`}`;
    const res = await fetch(`${BASE}/auto-log/preview?${query}`, { headers: { accept: "application/json" }, signal });
    return res.status === 200 ? parsePreview(await res.json()) : null;
  } catch {
    return null;
  }
}

async function send(method: "PUT" | "POST", path: string, body: unknown): Promise<{ readonly status: number; readonly json: unknown } | null> {
  try {
    const res = await fetch(`${BASE}${path}`, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

/** Thân `PUT /auto-log/schedule`: bật (`enabled: true` chỉ từ nút có lời đồng ý), sửa giờ (không gửi `enabled`), hoặc tắt. */
export type ScheduleChange =
  | { readonly enabled: false }
  | { readonly enabled?: true; readonly days: readonly AutoLogDay[]; readonly thresholdMinutes: number };

/** `null` = chưa lưu được. */
export async function putAutoLogSchedule(change: ScheduleChange): Promise<AutoLogScheduleDto | null> {
  const r = await send("PUT", "/auto-log/schedule", change);
  return r !== null && r.status === 200 ? parseSchedule(r.json) : null;
}

export async function postDismissHint(): Promise<boolean> {
  return (await send("POST", "/auto-log/hint/dismiss", {}))?.status === 200;
}

/** `false` = không đổi được dòng nào. */
export async function postHold(date: string, entryIds: readonly number[], held: boolean): Promise<boolean> {
  return (await send("POST", "/drafts/hold", { date, entryIds, held }))?.status === 200;
}
