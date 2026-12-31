import { isCalendarDay } from "./day-logic.ts";

/**
 * `POST /api/worklog-assistant/worklogs/move` (204, "Hợp đồng API"; khai báo lại, web không import server). Một lần chuyển có thể mất tới
 * 40 giây nên không đặt hạn chờ, và **không bao giờ tự gửi lại**: kết quả không nhận ra được là "chưa rõ".
 */

export interface MoveBody {
  readonly worklogId: string;
  readonly issueKey: string;
  readonly fromDate: string;
  readonly toDate: string;
}

export type MoveWarning = "check_time" | "check_description";

/** Câu của một dòng Jira hay app từ chối riêng worklog đó. */
export type RowRefusal =
  | { readonly kind: "rejected" | "forbidden" | "not_found"; readonly messages: readonly string[] }
  | { readonly kind: "not_applied" | "worklog_not_found" | "worklog_restricted" }
  | { readonly kind: "worklog_changed"; readonly date: string };

/** Lỗi chung: dừng cả lô. `jira` là câu của Jira khi có. */
export type MoveStop =
  | { readonly kind: "unreachable" | "redirect" | "not_jira"; readonly jira: readonly string[] }
  | { readonly kind: "http"; readonly status: number; readonly jira: readonly string[] }
  /** Server nói "chưa rõ": lỗi HTTP của Jira, hay đứt kết nối giữa chừng (`status` vắng). */
  | { readonly kind: "uncertain"; readonly status?: number }
  /** Mất trả lời, 5xx của app hay proxy, thân lạ, mã ngoài bảng. */
  | { readonly kind: "lost" }
  | { readonly kind: "move_in_progress" | "needs_reentry" | "identity_changed" | "not_connected" | "jira_url_not_set" | "invalid" };

export type MoveOutcome =
  | { readonly kind: "moved"; readonly warnings: readonly MoveWarning[] }
  | { readonly kind: "refused"; readonly refusal: RowRefusal }
  /** Chắc chắn chưa đổi, lỗi chung. */
  | { readonly kind: "stopped"; readonly stop: MoveStop }
  /** Không rõ Jira đã đổi chưa; `jiraDate` = ngày Jira đang ghi khi server đọc lại được. */
  | { readonly kind: "unsure"; readonly stop: MoveStop; readonly jiraDate: string | null };

const LOST: MoveOutcome = { kind: "unsure", stop: { kind: "lost" }, jiraDate: null };

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const isDay = (x: unknown): x is string => typeof x === "string" && isCalendarDay(x);
const isStatus = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
const messagesOf = (x: unknown): readonly string[] => (Array.isArray(x) ? x.filter((m): m is string => typeof m === "string" && m.trim() !== "") : []);

/** Lỗi chung của Jira theo dạng lỗi một dòng của `POST /log-batch` (và `check` của `jira_check_failed`). */
function jiraStop(error: Record<string, unknown>): MoveStop | null {
  const jira = messagesOf(error.messages);
  switch (error.kind) {
    case "unreachable":
    case "redirect":
    case "not_jira":
      return { kind: error.kind, jira };
    case "http":
      return isStatus(error.status) ? { kind: "http", status: error.status, jira } : null;
    default:
      return null;
  }
}

function failedOf(error: unknown): MoveOutcome {
  if (!isObject(error)) return LOST;
  if (error.kind === "rejected" || error.kind === "forbidden" || error.kind === "not_found") {
    return { kind: "refused", refusal: { kind: error.kind, messages: messagesOf(error.messages) } };
  }
  if (error.kind === "not_applied") return { kind: "refused", refusal: { kind: "not_applied" } };
  const stop = jiraStop(error);
  return stop === null ? LOST : { kind: "stopped", stop };
}

function uncertainOf(error: unknown, jiraDate: unknown): MoveOutcome {
  if (!isObject(error) || (jiraDate !== null && !isDay(jiraDate))) return LOST;
  const status = error.kind === "http" && isStatus(error.status) ? { status: error.status } : {};
  return { kind: "unsure", stop: { kind: "uncertain", ...status }, jiraDate };
}

/** `check` của `422 jira_check_failed`: Jira lỗi trước bước sửa. Loại ngoài bảng (vd `forbidden`) → câu mã HTTP như `POST /log-batch`. */
function checkStop(check: unknown): MoveOutcome {
  if (!isObject(check) || typeof check.kind !== "string") return LOST;
  const status = isStatus(check.status) ? check.status : check.kind === "forbidden" ? 403 : null;
  const stop = jiraStop(check) ?? (status === null ? ({ kind: "unreachable", jira: [] } as const) : ({ kind: "http", status, jira: [] } as const));
  return { kind: "stopped", stop };
}

/** Status + JSON (`null` = không có trả lời) → kết quả một lần chuyển (thuần, có test). */
export function moveOutcomeOf(r: { readonly status: number; readonly json: unknown } | null): MoveOutcome {
  if (r === null || !isObject(r.json)) return LOST;
  const { status, json } = r;
  if (status === 200) {
    if (json.status === "moved" && Array.isArray(json.warnings)) {
      // Cảnh báo lạ không đổi việc Jira đã ghi ngày mới.
      return { kind: "moved", warnings: json.warnings.filter((w): w is MoveWarning => w === "check_time" || w === "check_description") };
    }
    if (json.status === "failed") return failedOf(json.error);
    if (json.status === "uncertain") return uncertainOf(json.error, json.jiraDate);
    return LOST;
  }
  const stopped = (stop: MoveStop): MoveOutcome => ({ kind: "stopped", stop });
  switch (`${status} ${String(json.error)}`) {
    case "400 invalid_input":
    case "400 invalid_date":
      return stopped({ kind: "invalid" });
    case "404 worklog_not_found":
      return { kind: "refused", refusal: { kind: "worklog_not_found" } };
    case "409 worklog_changed":
      return isDay(json.date) ? { kind: "refused", refusal: { kind: "worklog_changed", date: json.date } } : LOST;
    case "409 worklog_restricted":
      return { kind: "refused", refusal: { kind: "worklog_restricted" } };
    // Lần trước có thể vẫn đang đổi: chưa rõ, không nói là chưa chuyển.
    case "409 move_in_progress":
      return { kind: "unsure", stop: { kind: "move_in_progress" }, jiraDate: null };
    case "409 jira_url_not_set":
      return stopped({ kind: "jira_url_not_set" });
    case "409 not_connected":
      return stopped({ kind: "not_connected" });
    case "409 needs_reentry":
      return stopped({ kind: json.reason === "identity_changed" ? "identity_changed" : "needs_reentry" });
    case "422 jira_check_failed":
      return checkStop(json.check);
    default:
      return LOST;
  }
}

export async function postMove(body: MoveBody): Promise<MoveOutcome> {
  try {
    const res = await fetch("/api/worklog-assistant/worklogs/move", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    return moveOutcomeOf({ status: res.status, json: await res.json().catch(() => null) });
  } catch {
    return LOST;
  }
}
