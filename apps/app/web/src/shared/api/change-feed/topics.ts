import type { QueryKey } from "@tanstack/react-query";

/** Chủ đề thay đổi (052, D-2) → query key cần tải lại. Chủ đề lạ bị bỏ qua. `app.session` do `SESSION_TOPIC` xử lý riêng. */
export const SESSION_TOPIC = "app.session";

const TOPIC_QUERY_KEYS: Readonly<Record<string, readonly QueryKey[]>> = {
  // 103 (D-5): bản dịch mới không đích chỉ tới member qua `translator.issues` → tải lại cả chuông và số chưa đọc của `/projects`.
  // 054b (D-1): khối quan hệ (cha / sub-issue) của trang issue: quan hệ đổi sau vòng poll, bản dịch title của con xong.
  "translator.issues": [
    ["translator", "issue-list"],
    ["translator", "issue-page"],
    ["translator", "backlog"],
    ["translator", "unread"],
    ["translator", "viewing-project"],
    ["translator", "issue-sub-issues"],
  ],
  // 118: danh sách owner member được thêm board (PUT của admin phát mọi chủ đề translator) → lối vào của member hiện/ẩn không cần tải lại.
  // 120a: màn project của admin + huy hiệu mục nav "Project" (board thêm/gỡ, mốc đã xem).
  "translator.projects": [
    ["translator", "viewing-project"],
    ["translator", "onboarding"],
    ["translator", "backlog"],
    ["translator", "issue-list"],
    ["translator", "member-owners"],
    ["admin", "projects", "manage"],
  ],
  "translator.unread": [["translator", "unread"], ["translator", "viewing-project"], ["translator", "issue-list"], ["translator", "issue-page"]],
  "translator.queue": [["translator", "queue"]],
  "translator.status": [["translator", "status"], ["translator", "status-summary"]],
  "admin.members": [["admin", "members"]],
  "admin.invites": [["admin", "invites"], ["admin", "grantable-tools"]],
  "admin.aiSettings": [["admin", "ai-settings"]],
  // 092: chỉ query nhắc (đọc bộ nhớ server). Query trang ngày/lịch (đọc Jira) để tắt nên không bao giờ nằm ở đây.
  // 205: và lịch tự log (đọc DB). Nhìn trước ở bảng nháp có thể đọc Jira nên không nằm ở đây: lịch tải lại thì bảng gọi lại không `check`.
  "worklog-assistant.reminder": [["worklog-assistant", "reminder"], ["worklog-assistant", "auto-log-schedule"]],
  // 145: bảng việc của chính người xem (server chỉ phát tới họ). 196: và số ở menu (query tắt ở `/todo` nên không sinh request ở đó).
  "todo.board": [["todo", "board"], ["todo", "today-count"]],
  // 176f: memo của chính người xem đổi trạng thái hay tiến độ (server chỉ phát tới chủ memo). Danh sách channel (hỏi Slack) không tải lại.
  "slack-catchup.memo": [["slack-catchup", "memo-latest"], ["slack-catchup", "memos"], ["slack-catchup", "memo"]],
  // 223, 233: tin của chính người xem tới, bị thu hồi hay được đọc (server chỉ phát tới họ).
  "app.messages": [["app", "messages", "unread"], ["app", "messages", "list"]],
  [SESSION_TOPIC]: [["app", "session"]],
};

/**
 * Query mà tín hiệu tới lúc nó **đang tải** không được gộp vào lần tải đó (092): lần tải đang chạy có thể đã được server trả lời
 * trước thay đổi (vd `GET /reminder` trả `counting` rồi lần đếm nền xong ngay sau, hoặc tín hiệu ghi nhận trước khi luồng mở), mà
 * TanStack gộp `invalidateQueries` vào lần tải đang chạy (kể cả `cancelRefetch: true` khi query chưa có dữ liệu) và lần tải đó xoá
 * cờ "cũ" khi xong → mất tín hiệu tới lần poll sau. Với các query này, controller tải lại **thêm một lần sau khi** lần đang chạy xong.
 * Chỉ dành cho query rẻ (đọc bộ nhớ server); query đọc hệ ngoài không vào đây.
 */
const REREAD_AFTER_IN_FLIGHT: readonly QueryKey[] = [
  ["worklog-assistant", "reminder"],
  // 205: tín hiệu của lần lưu, lần giữ tới lúc lịch đang tải thì bảng nháp không biết phải kiểm lại.
  ["worklog-assistant", "auto-log-schedule"],
  // 145: hai tab cùng ghi, tín hiệu tới lúc bảng đang tải bị gộp mất việc của tab kia.
  ["todo", "board"],
  // 196: cùng lý do; câu đếm đang chạy có thể đã được trả lời trước lần ghi của tab kia.
  ["todo", "today-count"],
  // 176f: tiến độ dồn dập, mất tín hiệu cuối là kẹt ở "đang chạy".
  ["slack-catchup", "memo-latest"],
  // 177f: danh sách và trang đọc, cùng lý do; 404 sau khi xoá không được mất.
  ["slack-catchup", "memos"],
  ["slack-catchup", "memo"],
  // 223: tin quan trọng tới, hay vừa bị thu hồi (233), lúc đang tải thì không được lỡ.
  ["app", "messages", "unread"],
  ["app", "messages", "list"],
];

/** `queryKey` thuộc nhóm "tải lại thêm một lần sau lần đang chạy" (so tiền tố như `invalidateQueries`). */
export function rereadsAfterInFlight(queryKey: readonly unknown[]): boolean {
  return REREAD_AFTER_IN_FLIGHT.some((k) => k.every((part, i) => queryKey[i] === part));
}

/** Các query key của nhóm "tải lại thêm một lần sau lần đang chạy". */
export function rereadAfterInFlightKeys(): readonly QueryKey[] {
  return REREAD_AFTER_IN_FLIGHT;
}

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
