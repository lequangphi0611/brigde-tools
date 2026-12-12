import type { QueryKey } from "@tanstack/react-query";

/** Chủ đề thay đổi (052, D-2) → query key cần tải lại. Chủ đề lạ bị bỏ qua. `app.session` do `SESSION_TOPIC` xử lý riêng. */
export const SESSION_TOPIC = "app.session";

const TOPIC_QUERY_KEYS: Readonly<Record<string, readonly QueryKey[]>> = {
  "translator.issues": [["translator", "issue-list"], ["translator", "issue-page"], ["translator", "backlog"]],
  "translator.projects": [["translator", "viewing-project"], ["translator", "onboarding"], ["translator", "backlog"], ["translator", "issue-list"]],
  "translator.unread": [["translator", "unread"], ["translator", "viewing-project"], ["translator", "issue-list"], ["translator", "issue-page"]],
  "translator.queue": [["translator", "queue"]],
  "translator.status": [["translator", "status"], ["translator", "status-summary"]],
  "admin.members": [["admin", "members"]],
  "admin.invites": [["admin", "invites"], ["admin", "grantable-tools"]],
  "admin.aiSettings": [["admin", "ai-settings"]],
  // 092: chỉ query nhắc (đọc bộ nhớ server). Query trang ngày/lịch (đọc Jira) để tắt nên không bao giờ nằm ở đây.
  "worklog-assistant.reminder": [["worklog-assistant", "reminder"]],
  [SESSION_TOPIC]: [["app", "session"]],
};

/** Hợp (không trùng, giữ thứ tự gặp đầu tiên) các query key của một tập chủ đề. */
export function queryKeysForTopics(topics: readonly string[]): QueryKey[] {
  const seen = new Set<string>();
  const out: QueryKey[] = [];
  for (const topic of topics) {
    if (!Object.prototype.hasOwnProperty.call(TOPIC_QUERY_KEYS, topic)) continue;
    for (const key of TOPIC_QUERY_KEYS[topic] ?? []) {
      const id = JSON.stringify(key);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(key);
    }
  }
  return out;
}
