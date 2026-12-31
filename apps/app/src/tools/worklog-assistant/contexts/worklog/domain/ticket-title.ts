import { isJiraIssueKey } from "./jira-issue-key.ts";
import { DRAFT_LIMITS } from "./worklog-draft.ts";

/** Trần số ticket mỗi lần đọc title (201 D-3): bằng số dòng nháp tối đa của một ngày, nên bảng một ngày luôn hỏi được trong một lần. */
export const MAX_TICKET_TITLES = DRAFT_LIMITS.entriesPerDay;

/** Khoá ticket của một lần đọc title (201 D-3): 1–30 khoá đúng dạng (chữ hoa), không lặp. Sai → `null`. Thuần. */
export function ticketTitleKeysOf(raw: readonly string[]): readonly string[] | null {
  if (raw.length === 0 || raw.length > MAX_TICKET_TITLES) return null;
  if (!raw.every((k) => isJiraIssueKey(k)) || new Set(raw).size !== raw.length) return null;
  return raw;
}
