import { describe, expect, it } from "vitest";
import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import type { SessionDto } from "./api.ts";
import { tools as registry } from "../tool-registry.ts";
import { adminRouteTarget, bannerTools, showsGitHubLogin, defaultLanding, noAccessCopy, noAccessReason, toolAccessTarget, visibleBell, visibleNavItems, visibleTools } from "./tool-access.ts";

const Icon = () => null;
const translator: ToolDefinition = { id: "translator", name: "Issue Translator", icon: Icon, nav: [] };
const sys: ToolDefinition = { id: "admin", name: "Quản trị", icon: Icon, nav: [], system: true };
const tools = [translator, sys];

const admin: SessionDto = { state: "authenticated", user: { username: "a", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }] } };
const member: SessionDto = { state: "authenticated", user: { username: "m", role: "member", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } };
const bare: SessionDto = { state: "authenticated", user: { username: "m", role: "member", mustChangePassword: false }, access: { tools: [] } };
const sneaky: SessionDto = { state: "authenticated", user: { username: "m", role: "member", mustChangePassword: false }, access: { tools: [{ tool: "admin" }] } };

describe("030 AC-13 visibleTools", () => {
  it("admin thấy mọi tool kể cả tool hệ thống", () => {
    expect(visibleTools(tools, admin)).toEqual([translator, sys]);
  });
  it("member chỉ thấy tool được cấp, không bao giờ tool hệ thống", () => {
    expect(visibleTools(tools, member)).toEqual([translator]);
    expect(visibleTools(tools, bare)).toEqual([]);
    expect(visibleTools(tools, sneaky)).toEqual([]);
  });
  it("chưa biết phiên: giữ nguyên (fail open)", () => {
    expect(visibleTools(tools, null)).toEqual(tools);
    expect(visibleTools(tools, { state: "anonymous" })).toEqual(tools);
  });
});

describe("030 AC-13 toolAccessTarget", () => {
  it("route của translator + member không tool → no_access", () => {
    expect(toolAccessTarget("translator", tools, bare)).toBe("no_access");
  });
  it("route nền tảng (không thuộc tool) và admin → null", () => {
    expect(toolAccessTarget(null, tools, bare)).toBeNull();
    expect(toolAccessTarget("translator", tools, admin)).toBeNull();
    expect(toolAccessTarget("translator", tools, member)).toBeNull();
  });
  it("tool hệ thống: member bị chặn, admin qua", () => {
    expect(toolAccessTarget("admin", tools, member)).toBe("no_access");
    expect(toolAccessTarget("admin", tools, admin)).toBeNull();
  });
  it("chưa biết phiên → null", () => {
    expect(toolAccessTarget("translator", tools, null)).toBeNull();
  });
});

describe("biến thể trang chưa được cấp quyền", () => {
  it("không thấy tool nào → no-tools; có tool khác → tool", () => {
    expect(noAccessReason(tools, bare)).toBe("no-tools");
    expect(noAccessReason(tools, member)).toBe("tool");
  });
  it("copy chốt", () => {
    expect(noAccessCopy("no-tools", "X")).toMatchObject({ title: "Chưa có tool nào", message: "Tài khoản của bạn chưa được cấp tool nào. Liên hệ admin để được cấp quyền." });
    expect(noAccessCopy("tool", "Issue Translator")).toMatchObject({ title: "Không có quyền truy cập", message: "Bạn chưa được cấp quyền dùng Issue Translator. Liên hệ admin nếu bạn cần dùng." });
    expect(noAccessCopy("tool", "X").link).toBe("Mở trang Tài khoản");
  });
});

describe("061 AC-11 mục và guard chỉ admin", () => {
  const nav = (label: string, adminOnly?: true) => ({ label, icon: Icon, to: "/" as const, testId: label, activeOn: [], ...(adminOnly ? { adminOnly } : {}) });
  const tool: ToolDefinition = { ...translator, nav: [nav("Inbox"), nav("Backlog"), nav("Hàng đợi", true), nav("Tình trạng", true)] };
  const labels = (s: SessionDto | null) => visibleNavItems(tool, s).map((i) => i.label);
  it("admin thấy bốn mục, member chỉ Inbox/Backlog", () => {
    expect(labels(admin)).toEqual(["Inbox", "Backlog", "Hàng đợi", "Tình trạng"]);
    expect(labels(member)).toEqual(["Inbox", "Backlog"]);
  });
  it("chưa biết phiên: giữ bốn mục (fail open)", () => {
    expect(labels(null)).toHaveLength(4);
    expect(labels({ state: "anonymous" })).toHaveLength(4);
  });
  it("adminRouteTarget: member admin_only; admin và chưa biết phiên null", () => {
    expect(adminRouteTarget(member)).toBe("admin_only");
    expect(adminRouteTarget(admin)).toBeNull();
    expect(adminRouteTarget(null)).toBeNull();
    expect(adminRouteTarget({ state: "anonymous" })).toBeNull();
  });
  it("copy biến thể admin", () => {
    expect(noAccessCopy("admin", "Issue Translator")).toEqual({
      title: "Không có quyền truy cập",
      message: "Trang này chỉ dành cho admin. Liên hệ admin nếu bạn cần xem.",
      hint: "Các trang khác của Issue Translator vẫn dùng bình thường.",
      link: "Mở trang Tài khoản",
    });
  });
});

describe("103 AC-9 visibleBell", () => {
  const bell = { useBell: (() => null) as never, useMarkAllRead: (() => null) as never };
  const withBell: ToolDefinition = { ...translator, bell };
  it("admin, member có translator và phiên chưa biết → chuông", () => {
    expect(visibleBell([withBell, sys], admin)).toBe(bell);
    expect(visibleBell([withBell, sys], member)).toBe(bell);
    expect(visibleBell([withBell, sys], null)).toBe(bell);
  });
  it("người không có translator → null", () => {
    expect(visibleBell([withBell, sys], bare)).toBeNull();
    expect(visibleBell([withBell, sys], sneaky)).toBeNull();
  });
  it("chuông của tool hiển thị đầu tiên có chuông", () => {
    expect(visibleBell([translator, sys], admin)).toBeNull();
  });
});

describe("088 AC-7 defaultLanding (D-6)", () => {
  const worklog: ToolDefinition = {
    id: "worklog-assistant",
    name: "Worklog Assistant",
    icon: Icon,
    nav: [
      { label: "Cài đặt Jira", icon: Icon, to: "/worklog-assistant/admin", testId: "nav-worklog-jira-settings", activeOn: ["/worklog-assistant/admin"], adminOnly: true },
      { label: "Kết nối Jira", icon: Icon, to: "/worklog-assistant", testId: "nav-worklog-home", activeOn: ["/worklog-assistant"] },
    ],
  };
  const translatorNav: ToolDefinition = { ...translator, nav: [{ label: "Inbox", icon: Icon, to: "/", testId: "nav-inbox", activeOn: ["/"] }] };
  const all = [translatorNav, worklog, sys];
  const m = (granted: Array<{ tool: string; projects?: string[] }>): SessionDto => ({
    state: "authenticated",
    user: { username: "m", role: "member", mustChangePassword: false },
    access: { tools: granted },
  });

  it("member chỉ thấy tool khác translator → mục nav hiển thị đầu tiên của tool hiển thị đầu tiên (bỏ mục adminOnly)", () => {
    expect(defaultLanding(all, m([{ tool: "worklog-assistant" }]))).toBe("/worklog-assistant");
  });
  it("giữ / khi: thấy translator, admin, không thấy tool nào, chưa biết phiên", () => {
    expect(defaultLanding(all, m([{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant" }]))).toBeNull();
    expect(defaultLanding(all, m([{ tool: "translator", projects: [] }]))).toBeNull();
    expect(defaultLanding(all, admin)).toBeNull();
    expect(defaultLanding(all, bare)).toBeNull();
    expect(defaultLanding(all, null)).toBeNull();
    expect(defaultLanding(all, { state: "anonymous" })).toBeNull();
    expect(defaultLanding(all, { state: "setup_required", setupAllowedHere: true })).toBeNull();
  });
  it("tool hiển thị đầu tiên không có mục nav nào cho người xem → giữ /", () => {
    const empty: ToolDefinition = { ...worklog, nav: [worklog.nav[0]!] };
    expect(defaultLanding([translatorNav, empty], m([{ tool: "worklog-assistant" }]))).toBeNull();
  });
  it("090: `landing` thắng mục nav đầu tiên khi người xem thấy mục đó; không thấy thì về mục nav hiển thị đầu tiên", () => {
    const day = { label: "Worklog theo ngày", icon: Icon, to: "/worklog-assistant/day", testId: "nav-worklog-day", activeOn: ["/worklog-assistant/day"] } as const;
    const noLanding: ToolDefinition = { ...worklog, nav: [day, ...worklog.nav] };
    const withDay: ToolDefinition = { ...noLanding, landing: "/worklog-assistant" };
    expect(defaultLanding([translatorNav, withDay], m([{ tool: "worklog-assistant" }]))).toBe("/worklog-assistant");
    expect(defaultLanding([translatorNav, noLanding], m([{ tool: "worklog-assistant" }]))).toBe("/worklog-assistant/day");
    expect(defaultLanding([translatorNav, { ...withDay, landing: "/worklog-assistant/admin" }], m([{ tool: "worklog-assistant" }]))).toBe("/worklog-assistant/day");
  });
  it("090: công cụ thật trong registry giữ trang mặc định /worklog-assistant/day cho member chỉ có Worklog Assistant", () => {
    expect(defaultLanding(registry, m([{ tool: "worklog-assistant" }]))).toBe("/worklog-assistant/day");
  });
});

describe("092 D-10 bannerTools", () => {
  const Banner = () => null;
  const worklog: ToolDefinition = { id: "worklog-assistant", name: "Worklog Assistant", icon: Icon, nav: [], banner: Banner };
  const withBanner = [translator, worklog, sys];
  const worklogMember: SessionDto = { state: "authenticated", user: { username: "w", role: "member", mustChangePassword: false }, access: { tools: [{ tool: "worklog-assistant" }] } };
  it("chỉ tool hiển thị có banner, theo thứ tự registry", () => {
    expect(bannerTools(withBanner, admin)).toEqual([worklog]);
    expect(bannerTools(withBanner, worklogMember)).toEqual([worklog]);
  });
  it("member không thấy tool có banner → không banner nào (không request API của tool đó)", () => {
    expect(bannerTools(withBanner, member)).toEqual([]);
    expect(bannerTools(withBanner, bare)).toEqual([]);
  });
  it("chưa biết phiên: không mount (không fail open)", () => {
    expect(bannerTools(withBanner, null)).toEqual([]);
    expect(bannerTools(withBanner, undefined)).toEqual([]);
    expect(bannerTools(withBanner, { state: "anonymous" })).toEqual([]);
  });
  it("registry thật: chỉ Worklog Assistant có banner", () => {
    expect(registry.filter((t) => t.banner !== undefined).map((t) => t.id)).toEqual(["worklog-assistant"]);
  });
});

describe("104 AC-9 showsGitHubLogin", () => {
  it("admin và member có translator thấy; member chỉ có tool khác hoặc chưa biết phiên không thấy", () => {
    expect(showsGitHubLogin(admin)).toBe(true);
    expect(showsGitHubLogin(member)).toBe(true);
    expect(showsGitHubLogin(bare)).toBe(false);
    expect(showsGitHubLogin({ ...bare, access: { tools: [{ tool: "worklog-assistant" }] } })).toBe(false);
    expect(showsGitHubLogin(null)).toBe(false);
    expect(showsGitHubLogin({ state: "anonymous" })).toBe(false);
  });
});

describe("173f: Slack Catchup trong registry thật chỉ admin thấy", () => {
  const ids = (s: SessionDto) => visibleTools(registry, s).map((t) => t.id);
  it("admin thấy, đứng sau Todo và trước Quản trị", () => {
    expect(ids(admin)).toEqual(["translator", "worklog-assistant", "todo", "slack-catchup", "admin"]);
  });
  it("175 AC-10, 174 AC-14, AC-15: \"Chọn channel\", \"Memo\" (177 AC-8) rồi \"Kết nối Slack\" đứng trước \"Cài đặt Slack\", không khai chỉ admin", () => {
    const nav = registry.find((t) => t.id === "slack-catchup")?.nav ?? [];
    expect(nav.map((n) => [n.testId, n.adminOnly ?? false])).toEqual([["nav-catchup-channels", false], ["nav-catchup-memos", false], ["nav-catchup-connections", false], ["nav-catchup-settings", true]]);
  });
  it("member không thấy, kể cả khi access có tên tool", () => {
    const claimed: SessionDto = { ...bare, access: { tools: [{ tool: "slack-catchup" }] } } as SessionDto;
    expect(ids(claimed)).toEqual([]);
    expect(toolAccessTarget("slack-catchup", registry, claimed)).toBe("no_access");
  });
});
