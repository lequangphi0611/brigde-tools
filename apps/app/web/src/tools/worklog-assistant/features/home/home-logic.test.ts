import { describe, expect, it } from "vitest";
import { homeState } from "./home-logic.ts";

describe("088 AC-1/AC-2 trạng thái trang tool", () => {
  it("chưa có dữ liệu: lỗi → error, còn lại → loading", () => {
    expect(homeState(undefined, false)).toBe("loading");
    expect(homeState(undefined, true)).toBe("error");
  });
  it("có dữ liệu: theo jira.configured, kể cả khi lần tải lại nền lỗi", () => {
    expect(homeState({ jira: { configured: false } }, false)).toBe("unset");
    expect(homeState({ jira: { configured: true } }, false)).toBe("ready");
    expect(homeState({ jira: { configured: true } }, true)).toBe("ready");
  });
});
