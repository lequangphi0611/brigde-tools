import type { JiraWorklog } from "../../../shared/ports/jira-gateway.port.ts";
import { parseJiraDateTime } from "./jira-datetime.ts";
import { isJiraAccountId, isJiraTextField } from "./jira-identity.ts";

const WORKLOG_ID = /^[0-9]{1,20}$/;
/** Id worklog Jira: 1–20 chữ số (090 D-3; 204: kiểm trước khi vào đường dẫn). Thuần. */
export const isJiraWorklogId = (v: unknown): v is string => typeof v === "string" && WORKLOG_ID.test(v);
const STARTED_MAX_LENGTH = 64;

/** Summary của ticket (090 D-3): 1–255 ký tự không ký tự điều khiển; sai/vắng/rỗng → `null`. Thuần. */
export function jiraIssueSummaryOf(raw: unknown): string | null {
  return isJiraTextField(raw, 1) ? raw : null;
}

const authorFieldOf = (v: unknown): string | null => (isJiraTextField(v, 1) ? v : null);

/** Trần độ dài description worklog (113 D-1), theo điểm mã: dài hơn → 1000 điểm mã đầu + `…`. Bằng trần description nháp (095). */
export const WORKLOG_DESCRIPTION_MAX_LENGTH = 1000;
/** Ký tự điều khiển bị bỏ (113 D-1): C0 trừ `\n` (tab đã thành dấu cách trước đó), DEL, C1. */
const DESCRIPTION_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;

/**
 * Description worklog (113 D-1): comment dạng chữ của worklog Jira (Server: chuỗi thô; Cloud: chữ adapter đã chuyển từ ADF). Không phải
 * chuỗi → `null`; `\r\n`/`\r` → `\n`; NFC; tab → một dấu cách; bỏ ký tự điều khiển khác (C0 trừ `\n`, DEL, C1); trim hai đầu; rỗng →
 * `null`; dài hơn `WORKLOG_DESCRIPTION_MAX_LENGTH` điểm mã → 1000 điểm mã đầu + `…`. Giữ xuống dòng bên trong và khoảng trắng giữa chữ. Thuần.
 */
export function worklogDescriptionOf(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw
    .replace(/\r\n?/g, "\n")
    .normalize("NFC")
    .replace(/\t/g, " ")
    .replace(DESCRIPTION_CONTROL, "")
    .trim();
  if (text === "") return null;
  const points = [...text];
  return points.length > WORKLOG_DESCRIPTION_MAX_LENGTH ? `${points.slice(0, WORKLOG_DESCRIPTION_MAX_LENGTH).join("")}…` : text;
}

/**
 * Một worklog từ JSON của Jira (`issue/{key}/worklog`, 090 D-3/D-4), dùng chung cho adapter và fake: `id` chuỗi chữ số (hoặc số
 * nguyên ≥ 0 → chuỗi), `started` qua `parseJiraDateTime`, `timeSpentSeconds` số nguyên ≥ 0; sai → `null` (adapter: `not_jira`).
 * `author` tuỳ chọn: `key`, `name` 1–255 ký tự không ký tự điều khiển, sai/vắng → `null`; `key` có mặt mà sai dạng → cả `name` cũng
 * `null` (không ai khớp). (113 D-1) `comment` qua `worklogDescriptionOf`: comment sai dạng chỉ cho `comment: null`, không bao giờ làm
 * worklog sai dạng. Mọi trường khác bị bỏ. Thuần.
 */
export function jiraWorklogOf(raw: unknown, issueKey: string, issueSummary: string | null): JiraWorklog | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { id, started, timeSpentSeconds, author, comment } = raw as Record<string, unknown>;
  const idText = typeof id === "number" && Number.isSafeInteger(id) && id >= 0 ? String(id) : id;
  if (!isJiraWorklogId(idText)) return null;
  if (typeof started !== "string" || started.length > STARTED_MAX_LENGTH) return null;
  const startedAt = parseJiraDateTime(started);
  if (startedAt === null) return null;
  if (typeof timeSpentSeconds !== "number" || !Number.isSafeInteger(timeSpentSeconds) || timeSpentSeconds < 0) return null;
  const a = author !== null && typeof author === "object" && !Array.isArray(author) ? (author as Record<string, unknown>) : {};
  const key = authorFieldOf(a["key"]);
  // `key` có mặt (kể cả `null`) nhưng sai dạng → không giữ `name`: không rơi về so `name` (D-2), worklog không là của ai.
  const name = key === null && a["key"] !== undefined ? null : authorFieldOf(a["name"]);
  return { id: idText, issueKey, issueSummary, author: { key, name }, startedAt, timeSpentSeconds, comment: worklogDescriptionOf(comment) };
}

/**
 * Một worklog Jira Cloud (102 D-6), dùng chung cho adapter và fake: như `jiraWorklogOf`, nhưng tác giả **chỉ** lấy từ `author.accountId`
 * (Cloud không có `key`/`name`; nếu có cũng bị bỏ): hợp lệ (`isJiraAccountId`) → `{ key: accountId, name: null }`; `accountId` có mặt mà
 * sai dạng → `null` (adapter: `not_jira`); không có tác giả hay `accountId` → `{ key: null, name: null }` (không của ai). (113 D-1) Không đọc
 * ADF: `comment` phải là chữ adapter (hoặc fake) đã chuyển bằng `adfPlainTextOf`, rồi qua `worklogDescriptionOf` (không phải chuỗi → `null`). Thuần.
 */
export function cloudWorklogOf(raw: unknown, issueKey: string, issueSummary: string | null): JiraWorklog | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { author } = raw as Record<string, unknown>;
  const a = author !== null && typeof author === "object" && !Array.isArray(author) ? (author as Record<string, unknown>) : {};
  const accountId = a["accountId"];
  if (accountId !== undefined && !isJiraAccountId(accountId)) return null;
  return jiraWorklogOf({ ...(raw as Record<string, unknown>), author: accountId === undefined ? {} : { key: accountId } }, issueKey, issueSummary);
}
