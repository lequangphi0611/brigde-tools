import { describe, expect, it } from "vitest";
import { queryKeysForTopics, rereadsAfterInFlight } from "./topics.ts";

describe("queryKeysForTopics (D-2)", () => {
  it("mỗi chủ đề ánh xạ đúng tập query key", () => {
    expect(queryKeysForTopics(["translator.issues"])).toEqual([
      ["translator", "issue-list"],
      ["translator", "issue-page"],
      ["translator", "backlog"],
      ["translator", "unread"],
      ["translator", "viewing-project"],
      ["translator", "issue-sub-issues"],
    ]);
    expect(queryKeysForTopics(["translator.projects"])).toEqual([
      ["translator", "viewing-project"],
      ["translator", "onboarding"],
      ["translator", "backlog"],
      ["translator", "issue-list"],
      ["translator", "member-owners"],
      ["admin", "projects", "manage"],
    ]);
    expect(queryKeysForTopics(["translator.unread"])).toEqual([["translator", "unread"], ["translator", "viewing-project"], ["translator", "issue-list"], ["translator", "issue-page"]]);
    expect(queryKeysForTopics(["translator.queue"])).toEqual([["translator", "queue"]]);
    expect(queryKeysForTopics(["translator.status"])).toEqual([["translator", "status"], ["translator", "status-summary"]]);
    expect(queryKeysForTopics(["admin.members"])).toEqual([["admin", "members"]]);
    expect(queryKeysForTopics(["admin.invites"])).toEqual([["admin", "invites"], ["admin", "grantable-tools"]]);
    expect(queryKeysForTopics(["admin.aiSettings"])).toEqual([["admin", "ai-settings"]]);
    expect(queryKeysForTopics(["worklog-assistant.reminder"])).toEqual([["worklog-assistant", "reminder"], ["worklog-assistant", "auto-log-schedule"]]);
    expect(queryKeysForTopics(["todo.board"])).toEqual([["todo", "board"], ["todo", "today-count"]]);
    expect(queryKeysForTopics(["slack-catchup.memo"])).toEqual([["slack-catchup", "memo-latest"], ["slack-catchup", "memos"], ["slack-catchup", "memo"]]);
    expect(queryKeysForTopics(["app.session"])).toEqual([["app", "session"]]);
    expect(queryKeysForTopics(["app.messages"])).toEqual([["app", "messages", "unread"], ["app", "messages", "list"]]);
  });

  it("103 AC-9: translator.issues (bản dịch mới tới member) tải lại cả chuông và số chưa đọc theo project", () => {
    const keys = queryKeysForTopics(["translator.issues"]).map((k) => JSON.stringify(k));
    expect(keys).toContain(JSON.stringify(["translator", "unread"]));
    expect(keys).toContain(JSON.stringify(["translator", "viewing-project"]));
  });

  it("054b D-1: translator.issues (vòng poll) tải lại khối quan hệ của trang issue", () => {
    expect(queryKeysForTopics(["translator.issues"]).map((k) => JSON.stringify(k))).toContain(JSON.stringify(["translator", "issue-sub-issues"]));
  });

  it("chủ đề lạ bị bỏ qua, không lỗi (kể cả tên trùng thuộc tính Object)", () => {
    expect(queryKeysForTopics(["nope", "__proto__", "toString", "translator.queue"])).toEqual([["translator", "queue"]]);
    expect(queryKeysForTopics([])).toEqual([]);
  });

  it("hợp nhiều chủ đề không trùng key", () => {
    const keys = queryKeysForTopics(["translator.issues", "translator.unread"]);
    expect(keys).toHaveLength(6);
    expect(new Set(keys.map((k) => JSON.stringify(k))).size).toBe(6);
  });

  it("chỉ query rẻ (nhắc 092, bảng việc 145, memo 176, tin nhắn 223) tải lại thêm sau lần đang chạy", () => {
    expect(rereadsAfterInFlight(["worklog-assistant", "reminder"])).toBe(true);
    expect(rereadsAfterInFlight(["worklog-assistant", "reminder", "x"])).toBe(true);
    expect(rereadsAfterInFlight(["todo", "board"])).toBe(true);
    expect(rereadsAfterInFlight(["app", "messages", "unread"])).toBe(true);
    expect(rereadsAfterInFlight(["app", "messages", "list"])).toBe(true);
    expect(rereadsAfterInFlight(["todo", "today-count", "mai"])).toBe(true);
    expect(rereadsAfterInFlight(["slack-catchup", "memo-latest", "phi"])).toBe(true);
    expect(rereadsAfterInFlight(["slack-catchup", "channels"])).toBe(false);
    expect(rereadsAfterInFlight(["slack-catchup", "memos", "phi"])).toBe(true);
    expect(rereadsAfterInFlight(["slack-catchup", "memo", "1", "phi"])).toBe(true);
    expect(rereadsAfterInFlight(["worklog-assistant", "calendar"])).toBe(false);
    expect(rereadsAfterInFlight(["worklog-assistant"])).toBe(false);
    expect(rereadsAfterInFlight(["translator", "queue"])).toBe(false);
  });
});
