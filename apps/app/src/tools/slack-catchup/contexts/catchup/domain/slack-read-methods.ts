/**
 * Method đọc Slack (145, ADR-0061): danh sách cố định các method Web API mà tool được gọi. Lớp vận chuyển chặn mọi method khác
 * trước khi gửi request. `chat.getPermalink` chỉ lấy link, không gửi tin. Thêm method mới phải sửa danh sách này và test giữ nó.
 */
export const SLACK_READ_METHODS = [
  "auth.test",
  "users.conversations",
  "conversations.history",
  "conversations.replies",
  "users.info",
  "chat.getPermalink",
] as const;

export type SlackReadMethod = (typeof SLACK_READ_METHODS)[number];

export function isSlackReadMethod(method: unknown): method is SlackReadMethod {
  return typeof method === "string" && (SLACK_READ_METHODS as readonly string[]).includes(method);
}
