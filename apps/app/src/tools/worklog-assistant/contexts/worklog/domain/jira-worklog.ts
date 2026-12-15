import type { JiraWorklog } from "../../../shared/ports/jira-gateway.port.ts";
import { parseJiraDateTime } from "./jira-datetime.ts";
import { isJiraAccountId, isJiraTextField } from "./jira-identity.ts";

const WORKLOG_ID = /^[0-9]{1,20}$/;
const STARTED_MAX_LENGTH = 64;

/** Summary của ticket (090 D-3): 1–255 ký tự không ký tự điều khiển; sai/vắng/rỗng → `null`. Thuần. */
export function jiraIssueSummaryOf(raw: unknown): string | null {
  return isJiraTextField(raw, 1) ? raw : null;
}

const authorFieldOf = (v: unknown): string | null => (isJiraTextField(v, 1) ? v : null);

/**
 * Một worklog từ JSON của Jira (`issue/{key}/worklog`, 090 D-3/D-4), dùng chung cho adapter và fake: `id` chuỗi chữ số (hoặc số
 * nguyên ≥ 0 → chuỗi), `started` qua `parseJiraDateTime`, `timeSpentSeconds` số nguyên ≥ 0; sai → `null` (adapter: `not_jira`).
 * `author` tuỳ chọn: `key`, `name` 1–255 ký tự không ký tự điều khiển, sai/vắng → `null`; `key` có mặt mà sai dạng → cả `name` cũng
 * `null` (không ai khớp). Mọi trường khác bị bỏ. Thuần.
 */
export function jiraWorklogOf(raw: unknown, issueKey: string, issueSummary: string | null): JiraWorklog | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { id, started, timeSpentSeconds, author } = raw as Record<string, unknown>;
  const idText = typeof id === "number" && Number.isSafeInteger(id) && id >= 0 ? String(id) : id;
  if (typeof idText !== "string" || !WORKLOG_ID.test(idText)) return null;
  if (typeof started !== "string" || started.length > STARTED_MAX_LENGTH) return null;
  const startedAt = parseJiraDateTime(started);
  if (startedAt === null) return null;
  if (typeof timeSpentSeconds !== "number" || !Number.isSafeInteger(timeSpentSeconds) || timeSpentSeconds < 0) return null;
  const a = author !== null && typeof author === "object" && !Array.isArray(author) ? (author as Record<string, unknown>) : {};
  const key = authorFieldOf(a["key"]);
  // `key` có mặt (kể cả `null`) nhưng sai dạng → không giữ `name`: không rơi về so `name` (D-2), worklog không là của ai.
  const name = key === null && a["key"] !== undefined ? null : authorFieldOf(a["name"]);
  return { id: idText, issueKey, issueSummary, author: { key, name }, startedAt, timeSpentSeconds };
}

/**
 * Một worklog Jira Cloud (102 D-6), dùng chung cho adapter và fake: như `jiraWorklogOf`, nhưng tác giả **chỉ** lấy từ `author.accountId`
 * (Cloud không có `key`/`name`; nếu có cũng bị bỏ): hợp lệ (`isJiraAccountId`) → `{ key: accountId, name: null }`; `accountId` có mặt mà
 * sai dạng → `null` (adapter: `not_jira`); không có tác giả hay `accountId` → `{ key: null, name: null }` (không của ai). Thuần.
 */
export function cloudWorklogOf(raw: unknown, issueKey: string, issueSummary: string | null): JiraWorklog | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { author } = raw as Record<string, unknown>;
  const a = author !== null && typeof author === "object" && !Array.isArray(author) ? (author as Record<string, unknown>) : {};
  const accountId = a["accountId"];
  if (accountId !== undefined && !isJiraAccountId(accountId)) return null;
  return jiraWorklogOf({ ...(raw as Record<string, unknown>), author: accountId === undefined ? {} : { key: accountId } }, issueKey, issueSummary);
}
