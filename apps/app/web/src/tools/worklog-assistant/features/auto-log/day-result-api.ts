import { parseAutoLogResult, type AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { worklogReminderQueryKey } from "../reminder/index.ts";

/** `GET /auto-log/result` (206): chỉ trang ngày (và bảng nháp) dùng, nên không nằm trong phần tải đầu. */

export interface AutoLogCheckDto {
  readonly issueKey: string;
  readonly checks: ReadonlyArray<"day" | "author">;
}

export type AutoLogDayResultDto = AutoLogResultDto & { readonly checks: readonly AutoLogCheckDto[] };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isCheck = (x: unknown): x is AutoLogCheckDto =>
  isObject(x) && typeof x.issueKey === "string" && Array.isArray(x.checks) && x.checks.every((c) => c === "day" || c === "author");

/** Thân trả lời; sai dạng → `null`. */
export function parseAutoLogDayResult(json: unknown): { readonly result: AutoLogDayResultDto | null } | null {
  if (!isObject(json)) return null;
  if (json.result === null) return { result: null };
  const result = parseAutoLogResult(json.result);
  const checks = isObject(json.result) ? json.result.checks : undefined;
  return result !== null && Array.isArray(checks) && checks.every(isCheck) ? { result: { ...result, checks } } : null;
}

/**
 * Nằm dưới key của query nhắc: tín hiệu `worklog-assistant.reminder` (và lần "tải lại thêm một lần") so tiền tố nên đọc lại cả kết quả ngày.
 */
export const autoLogResultQueryKey = (date: string) => [...worklogReminderQueryKey, "auto-log-result", date] as const;

/** Đọc không được thì ném (trang ngày chỉ không hiện dòng này). */
export async function fetchAutoLogResult(date: string, signal: AbortSignal): Promise<AutoLogDayResultDto | null> {
  const res = await fetch(`/api/worklog-assistant/auto-log/result?date=${encodeURIComponent(date)}`, { headers: { accept: "application/json" }, signal });
  const body = res.status === 200 ? parseAutoLogDayResult(await res.json()) : null;
  if (body === null) throw new Error("auto-log result load failed");
  return body.result;
}
