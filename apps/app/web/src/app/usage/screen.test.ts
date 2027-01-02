import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { queryClient } from "../query-client.ts";
import { routeTree } from "../router.tsx";
import { isNewOpen, reportedScreen, ROUTE_USAGE, screenOf, usageBody } from "./screen.ts";

async function screenAt(path: string) {
  const router = createRouter({ routeTree, context: { queryClient }, history: createMemoryHistory({ initialEntries: [path] }) });
  await router.load();
  return screenOf(router.state.location.pathname, router.state.matches);
}

describe("route → tool được báo (220)", () => {
  // Đỏ ở đây = vừa thêm hay bỏ route: khai nó ở `ROUTE_USAGE` (id tool, hoặc `null` cho trang tài khoản, quản trị, cấu hình).
  it("mọi route của app đều được khai", () => {
    const router = createRouter({ routeTree, context: { queryClient } });
    const ids = Object.keys(router.routesById).filter((id) => id !== "__root__");
    expect(Object.keys(ROUTE_USAGE).sort()).toEqual(ids.sort());
  });

  it("route của app/ và trang cấu hình không báo, route còn lại báo đúng tool của nó", () => {
    for (const [id, tool] of Object.entries(ROUTE_USAGE)) {
      const config = id === "/worklog-assistant/admin" || id === "/slack-catchup/admin";
      const first = id.split("/")[1] ?? "";
      const platform = ["setup", "login", "change-password", "account", "messages", "invite", "admin"].includes(first);
      const owner = ["worklog-assistant", "todo", "slack-catchup"].includes(first) ? first : "translator";
      expect([id, tool]).toEqual([id, config || platform ? null : owner]);
    }
  });
});

describe("screenOf", () => {
  it("màn của tool, kèm issue trong khung đọc", async () => {
    expect(await screenAt("/todo")).toEqual({ tool: "todo", path: "/todo" });
    expect(await screenAt("/queue?issue=I_A")).toEqual({ tool: "translator", path: "/queue", issue: "I_A" });
    expect(await screenAt("/queue")).toEqual({ tool: "translator", path: "/queue" });
    expect(await screenAt("/issues/I_kwDO%3D%3D")).toMatchObject({ tool: "translator" });
    expect(await screenAt("/slack-catchup/memos/3")).toEqual({ tool: "slack-catchup", path: "/slack-catchup/memos/3" });
  });

  it("địa chỉ gõ tay khác dạng chuẩn vẫn báo", async () => {
    expect(await screenAt("/issues/I_kwDO==")).toMatchObject({ tool: "translator" });
    expect(await screenAt("/TODO")).toMatchObject({ tool: "todo" });
  });

  it("đường lạ và trang ngoài tool không báo", async () => {
    for (const path of ["/khong-co", "/todo/", "/todo/thua", "/account", "/worklog-assistant/admin"]) {
      expect([path, await screenAt(path)]).toEqual([path, null]);
    }
  });

  it("match lỗi (không có quyền) không báo", () => {
    const leaf = { routeId: "/todo", pathname: "/todo", search: {} };
    expect(screenOf("/todo", [{ ...leaf, status: "error" }])).toBeNull();
    expect(screenOf("/todo", [{ ...leaf, status: "notFound" }])).toBeNull();
  });
});

describe("board và issue được báo (228)", () => {
  const leaf = (routeId: string, search: object = {}, params: object = {}) => [{ routeId, pathname: routeId, search, params, status: "success" }];
  const body = (routeId: string, search?: object, params?: object) => JSON.parse(usageBody(screenOf(routeId, leaf(routeId, search, params))!)) as unknown;

  it("Inbox, Backlog: board trên đường dẫn hoặc board đang xem; khung đọc mở thì kèm issue", () => {
    expect(body("/")).toEqual({ tool: "translator", board: "viewing" });
    expect(body("/backlog", { project: 3 })).toEqual({ tool: "translator", board: 3 });
    expect(body("/", { issue: "I_A" })).toEqual({ tool: "translator", board: "viewing", issue: "I_A" });
  });
  it("trang issue gửi issue; màn khác chỉ gửi issue khi khung đọc mở", () => {
    expect(body("/issues/$id", {}, { id: "I_S" })).toEqual({ tool: "translator", issue: "I_S" });
    expect(body("/queue", { issue: "I_P" })).toEqual({ tool: "translator", issue: "I_P" });
    for (const path of ["/queue", "/status", "/projects", "/onboarding"]) expect(body(path)).toEqual({ tool: "translator" });
  });
  it("tool khác không gửi gì thêm", () => {
    expect(body("/todo", { issue: "I_A" })).toEqual({ tool: "todo" });
  });
  it("issue quá dài, hay làm thân quá trần, thì bỏ trường issue", () => {
    expect(body("/", { issue: "I".repeat(151) })).toEqual({ tool: "translator", board: "viewing" });
    expect(body("/", { issue: "漢".repeat(100) })).toEqual({ tool: "translator", board: "viewing" });
  });
});

describe("reportedScreen", () => {
  const page = { pathname: "/todo", matches: [{ routeId: "/todo", pathname: "/todo", search: {}, status: "success" }], loadFailed: false };
  const session = { state: "authenticated", user: { mustChangePassword: false } };
  it("đã đăng nhập và trang tải được thì báo", () => {
    expect(reportedScreen({ ...page, session })).toEqual({ tool: "todo", path: "/todo" });
  });
  it("chưa biết phiên, chưa đăng nhập, buộc đổi mật khẩu, trang tải hỏng thì không", () => {
    expect(reportedScreen({ ...page, session: undefined })).toBeNull();
    expect(reportedScreen({ ...page, session: { state: "anonymous" } })).toBeNull();
    expect(reportedScreen({ ...page, session: { state: "authenticated", user: { mustChangePassword: true } } })).toBeNull();
    expect(reportedScreen({ ...page, session, loadFailed: true })).toBeNull();
  });
});

describe("isNewOpen", () => {
  const inbox = { tool: "translator", path: "/" } as const;
  it("đổi đường dẫn hoặc sang một issue thì là lượt mới; đóng khung đọc, render lại thì không", () => {
    expect(isNewOpen(null, inbox)).toBe(true);
    expect(isNewOpen(inbox, { ...inbox, path: "/backlog" })).toBe(true);
    expect(isNewOpen(inbox, { ...inbox, issue: "A" })).toBe(true);
    expect(isNewOpen({ ...inbox, issue: "A" }, { ...inbox, issue: "B" })).toBe(true);
    expect(isNewOpen({ ...inbox, issue: "A" }, { ...inbox, issue: "A" })).toBe(false);
    expect(isNewOpen({ ...inbox, issue: "A" }, inbox)).toBe(false);
    expect(isNewOpen(inbox, inbox)).toBe(false);
  });
});
