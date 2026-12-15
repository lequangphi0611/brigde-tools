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

describe("102 AC-13 câu trang tool theo Loại Jira", () => {
  it("Cloud nói email và API token; Server, đang tải hay lỗi → câu Server", async () => {
    const { readyBodyOf } = await import("./home-logic.ts");
    expect(readyBodyOf("cloud")).toBe("Mỗi người kết nối Jira bằng email và API token Atlassian của chính mình ở khối bên dưới.");
    expect(readyBodyOf("server")).toBe("Mỗi người kết nối Jira bằng Personal Access Token của chính mình ở khối bên dưới.");
    expect(readyBodyOf(undefined)).toBe(readyBodyOf("server"));
  });
});
