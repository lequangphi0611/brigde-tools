import { describe, expect, it } from "vitest";
import { isSlackReadMethod, SLACK_READ_METHODS } from "./slack-read-methods.ts";

describe("Method đọc Slack (170 AC-1)", () => {
  it("giữ đúng sáu method đọc", () => {
    expect([...SLACK_READ_METHODS]).toEqual([
      "auth.test",
      "users.conversations",
      "conversations.history",
      "conversations.replies",
      "users.info",
      "chat.getPermalink",
    ]);
  });

  it("method ghi hoặc lạ không phải method đọc", () => {
    for (const m of ["chat.postMessage", "chat.update", "reactions.add", "conversations.mark", "auth.revoke", "AUTH.TEST", "", " auth.test"]) {
      expect(isSlackReadMethod(m)).toBe(false);
    }
    expect(isSlackReadMethod(undefined)).toBe(false);
    expect(isSlackReadMethod("conversations.history")).toBe(true);
  });
});
