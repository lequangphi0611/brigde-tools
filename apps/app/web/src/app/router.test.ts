import { createMemoryHistory, createRouter, isRedirect } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { issuePanelNav } from "../tools/translator/features/issue-reader/index.ts";
import { AdminOnlyDenied, ToolAccessDenied } from "../shared/router/tool-guard.ts";
import { sessionQueryKey } from "./identity/api.ts";
import { queryClient } from "./query-client.ts";
import { inboxRoute, translatorRoutes } from "../tools/translator/routes.ts";
import { routeTree } from "./router.tsx";
import { landingGuard } from "./identity/root-guard.ts";
import { tools } from "./tool-registry.ts";

async function load(path: string) {
  const router = createRouter({ routeTree, context: { queryClient }, history: createMemoryHistory({ initialEntries: [path] }) });
  await router.load();
  const leaf = router.state.matches.at(-1);
  // Khớp trọn đường: route lá tiêu hết pathname (TanStack khớp mờ rồi hiện trang không tìm thấy khi còn thừa đoạn).
  const fullMatch = leaf !== undefined && leaf.pathname === router.state.location.pathname ? leaf : undefined;
  return { router, routeId: fullMatch?.routeId, params: fullMatch?.params as Record<string, string> | undefined };
}

describe("route của Todo (145)", () => {
  it("/todo là bảng việc", async () => {
    expect((await load("/todo")).routeId).toBe("/todo");
  });
});

describe("route của Slack Catchup (173f)", () => {
  it("/slack-catchup/connections là trang Kết nối Slack, /slack-catchup/admin là Cài đặt Slack (174f), /slack-catchup/channels là Chọn channel (175f), /slack-catchup và /slack-catchup/memos/$id là danh sách và trang đọc memo (177f)", async () => {
    expect((await load("/slack-catchup/connections")).routeId).toBe("/slack-catchup/connections");
    expect((await load("/slack-catchup/admin")).routeId).toBe("/slack-catchup/admin");
    expect((await load("/slack-catchup/channels")).routeId).toBe("/slack-catchup/channels");
    expect((await load("/slack-catchup")).routeId).toBe("/slack-catchup");
    expect((await load("/slack-catchup/memos/1")).routeId).toBe("/slack-catchup/memos/$id");
    expect((await load("/slack-catchup/memos")).routeId).toBeUndefined();
  });
});

describe("khu Tài khoản (029, 073)", () => {
  it("/account là Thông tin, /account/ai-key là trang Key AI (route cùng cấp, deep link được)", async () => {
    expect((await load("/account")).routeId).toBe("/account");
    expect((await load("/account/ai-key")).routeId).toBe("/account/ai-key");
    expect((await load("/account/ai-key/x")).routeId).toBeUndefined();
  });
});

describe("route của Issue Translator (URL đã khoá bởi toast ADR-0005 và e2e 008)", () => {
  it("/ là Inbox", async () => {
    expect((await load("/")).routeId).toBe("/");
  });

  it("107 AC-4: / nhận `view` relevant|all; giá trị sai bị bỏ (catch), không lỗi", async () => {
    expect((await load("/?view=all")).router.state.matches.at(-1)?.search).toMatchObject({ view: "all" });
    const validate = inboxRoute.options.validateSearch as { parse: (v: unknown) => unknown };
    expect(validate.parse({ view: "mine", state: "closed" })).toEqual({ state: "closed" });
    expect(validate.parse({ view: "relevant" })).toEqual({ view: "relevant" });
  });

  it("/onboarding là màn thêm project (022)", async () => {
    expect((await load("/onboarding")).routeId).toBe("/onboarding");
  });

  it("/projects/new là wizard thêm project (013b); step và url hợp lệ được giữ", async () => {
    const ok = await load("/projects/new?step=rules&url=https%3A%2F%2Fghes.example%2Forgs%2Fa%2Fprojects%2F1");
    expect(ok.routeId).toBe("/projects/new");
    expect(ok.router.state.matches.at(-1)?.search).toEqual({ step: "rules", url: "https://ghes.example/orgs/a/projects/1" });
    expect((await load("/onboarding?step=confirm")).router.state.matches.at(-1)?.search).toEqual({ step: "confirm" });
  });

  it("/issues/<encodeURIComponent(id)> giải mã id, kể cả + / =", async () => {
    const id = "MDU6SXNzdWUx+/ab=";
    const r = await load(`/issues/${encodeURIComponent(id)}`);
    expect(r.routeId).toBe("/issues/$id");
    expect(r.params?.id).toBe(id);
  });

  it("link tới issue mã hoá id giống encodeURIComponent (cùng dạng URL toast mở)", async () => {
    const { router } = await load("/");
    for (const id of ["MDU6SXNzdWUx+/ab=", "a b?#%", "I_A"]) {
      expect(router.buildLocation({ to: "/issues/$id", params: { id } }).href).toBe(`/issues/${encodeURIComponent(id)}`);
    }
  });

  it.each(["/khong-co", "/issues/a/b/c", "/issues/", "/issues/x/", "/issues/%E0%A4%A"])("%s không khớp trọn route nào (trang không tìm thấy)", async (path) => {
    expect((await load(path)).routeId).toBeUndefined();
  });

  describe("panel issue (027, ADR-0025)", () => {
    it.each(["/", "/backlog", "/queue"] as const)("%s nhận search `issue`", async (path) => {
      const { router, routeId } = await load(`${path}?issue=I_A`);
      expect(routeId).toBe(path);
      expect(router.state.matches.at(-1)?.search).toMatchObject({ issue: "I_A" });
    });

    it("mở panel: URL thật là route danh sách + issue, URL mặt nạ là /issues/<id> mã hoá như encodeURIComponent, unmaskOnReload bật", async () => {
      const { router } = await load("/");
      for (const id of ["MDU6SXNzdWUx+/ab=", "a b?#%", "I_A"]) {
        const loc = router.buildLocation(issuePanelNav("/", { state: "all", q: "課題" }, id));
        expect(loc.pathname).toBe("/");
        expect(loc.search).toEqual({ state: "all", q: "課題", issue: id });
        expect(loc.maskedLocation?.href).toBe(`/issues/${encodeURIComponent(id)}`);
        expect(loc.unmaskOnReload).toBe(true);
        expect(loc.maskedLocation?.unmaskOnReload).toBe(true);
      }
    });

    it("giữ search hiện tại của từng danh sách và ghi đè `issue` cũ", async () => {
      const { router } = await load("/backlog");
      const loc = router.buildLocation(issuePanelNav("/backlog", { project: 2, state: "closed", issue: "OLD" }, "I_Y"));
      expect(loc.pathname).toBe("/backlog");
      expect(loc.search).toEqual({ project: 2, state: "closed", issue: "I_Y" });
    });

    it("guard onboarding chạy khi vào route nhưng bỏ qua khi chỉ đổi search trong cùng route (cause = stay)", async () => {
      const calls: string[] = [];
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
        calls.push(String(input));
        return Promise.resolve(new Response(JSON.stringify({ hasProject: true }), { status: 200, headers: { "content-type": "application/json" } }));
      });
      try {
        queryClient.clear();
        queryClient.setQueryData(sessionQueryKey, { state: "authenticated", user: { username: "a", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }] } });
        const { router } = await load("/");
        const onboardingCalls = () => calls.filter((u) => u.includes("/api/onboarding")).length;
        expect(onboardingCalls()).toBe(1);
        // Không có RouterProvider: tự gọi load sau navigate (Transitioner làm việc đó trong app).
        await router.navigate(issuePanelNav("/", {}, "I_A"));
        await router.load();
        expect(router.state.matches.at(-1)?.cause).toBe("stay");
        await router.navigate({ to: "/", search: {}, replace: true });
        await router.load();
        expect(router.state.matches.at(-1)?.cause).toBe("stay");
        expect(onboardingCalls()).toBe(1);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});

describe("031 guard onboarding theo vai trò", () => {
  const session = (role: string) =>
    queryClient.setQueryData(sessionQueryKey, { state: "authenticated", user: { username: "u", role, mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: role === "admin" ? "all" : ["org:fake/1"] }] } });
  const spyOnboarding = () => {
    const calls: string[] = [];
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      calls.push(String(input));
      return Promise.resolve(new Response(JSON.stringify({ hasProject: false, configFile: "/c.json" }), { status: 200, headers: { "content-type": "application/json" } }));
    });
    return { calls, spy };
  };
  it("member: /, /backlog, /projects không gọi /api/onboarding và không chuyển hướng", async () => {
    const { calls, spy } = spyOnboarding();
    try {
      for (const path of ["/", "/backlog", "/projects"]) {
        queryClient.clear();
        session("member");
        const { router } = await load(path);
        expect(router.state.location.pathname).toBe(path);
      }
      expect(calls.filter((u) => u.includes("/api/onboarding"))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
  it("admin: vẫn gọi /api/onboarding (022)", async () => {
    const { calls, spy } = spyOnboarding();
    try {
      queryClient.clear();
      session("admin");
      await load("/");
      expect(calls.filter((u) => u.includes("/api/onboarding"))).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });
  /** `GET /api/projects/member-owners` trả `owners` (hoặc 500 khi `null`); route khác 200 `{}`. */
  const spyOwners = (owners: string[] | null) => {
    const calls: string[] = [];
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      calls.push(String(input));
      if (String(input).includes("/api/projects/member-owners")) {
        return Promise.resolve(owners === null ? new Response("{}", { status: 500 }) : new Response(JSON.stringify({ owners }), { status: 200, headers: { "content-type": "application/json" } }));
      }
      return Promise.resolve(new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    });
    return { calls, spy };
  };
  it("member: /onboarding là trang chỉ admin; /projects/new chỉ admin khi danh sách owner rỗng (118)", async () => {
    const { calls, spy } = spyOwners([]);
    try {
      for (const path of ["/onboarding", "/projects/new"]) {
        queryClient.clear();
        session("member");
        const { router } = await load(path);
        expect(router.state.matches.at(-1)?.error, path).toBeInstanceOf(AdminOnlyDenied);
      }
      expect(calls.filter((u) => u.includes("/api/onboarding") || u.includes("/api/status"))).toEqual([]);
      expect(calls.filter((u) => u.includes("/api/projects/member-owners"))).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });
  it("118 UI-3: member vào /projects/new khi có owner hoặc lỗi đọc; admin không đọc danh sách owner", async () => {
    for (const owners of [["fake"], null]) {
      const { calls, spy } = spyOwners(owners);
      try {
        queryClient.clear();
        session("member");
        const { router } = await load("/projects/new");
        expect(router.state.matches.at(-1)?.error, JSON.stringify(owners)).toBeUndefined();
        expect(router.state.location.pathname).toBe("/projects/new");
        expect(calls.filter((u) => u.includes("/api/onboarding") || u.includes("/api/status"))).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    }
    const { calls, spy } = spyOwners([]);
    try {
      queryClient.clear();
      session("admin");
      const { router } = await load("/projects/new");
      expect(router.state.matches.at(-1)?.error).toBeUndefined();
      expect(calls.filter((u) => u.includes("/api/projects/member-owners"))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("guard theo tool (030)", () => {
  const member = (tools: Array<{ tool: string; projects: string[] }>) =>
    queryClient.setQueryData(sessionQueryKey, { state: "authenticated", user: { username: "m", role: "member", mustChangePassword: false }, access: { tools } });

  it("mọi route của translator: member không tool → ToolAccessDenied, không gọi API, URL giữ nguyên", async () => {
    expect(translatorRoutes.length).toBeGreaterThan(0);
    for (const route of translatorRoutes) {
      const path = route.fullPath.replace("$id", "I_A");
      member([]);
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      try {
        const { router } = await load(path);
        const error = router.state.matches.find((m) => m.status === "error")?.error;
        expect(error, path).toBeInstanceOf(ToolAccessDenied);
        expect(router.state.location.pathname).toBe(path);
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        queryClient.clear();
      }
    }
  });

  it("061: member có translator mở /queue, /status → AdminOnlyDenied; admin qua; member không tool vẫn ToolAccessDenied (thứ tự guard)", async () => {
    for (const path of ["/queue", "/status", "/queue?issue=I_A"]) {
      member([{ tool: "translator", projects: ["org:fake/1"] }]);
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      try {
        const { router } = await load(path);
        expect(router.state.matches.find((m) => m.status === "error")?.error, path).toBeInstanceOf(AdminOnlyDenied);
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        queryClient.clear();
      }
      try {
        member([]);
        const { router } = await load(path);
        expect(router.state.matches.find((m) => m.status === "error")?.error, path).toBeInstanceOf(ToolAccessDenied);
      } finally {
        queryClient.clear();
      }
    }
  });

  it("route nền tảng /account không bị chặn", async () => {
    member([]);
    try {
      const { router, routeId } = await load("/account");
      expect(routeId).toBe("/account");
      expect(router.state.matches.some((m) => m.status === "error")).toBe(false);
    } finally {
      queryClient.clear();
    }
  });
});

describe("088 route của Worklog Assistant và trang mặc định của / (D-6)", () => {
  const as = (role: "admin" | "member", tools: Array<{ tool: string; projects?: string[] }>) =>
    queryClient.setQueryData(sessionQueryKey, { state: "authenticated", user: { username: "u", role, mustChangePassword: false }, access: { tools } });
  const errorOf = (router: Awaited<ReturnType<typeof load>>["router"]) => router.state.matches.find((m) => m.status === "error")?.error;

  it("URL: /worklog-assistant (trang tool) và /worklog-assistant/admin (Cài đặt Jira)", async () => {
    try {
      as("admin", []);
      expect((await load("/worklog-assistant")).routeId).toBe("/worklog-assistant");
      expect((await load("/worklog-assistant/admin")).routeId).toBe("/worklog-assistant/admin");
    } finally {
      queryClient.clear();
    }
  });

  it("090 URL: /worklog-assistant/day, `?date=` giữ nguyên văn dạng chuỗi (server quyết đúng/sai), link mã hoá như cũ", async () => {
    try {
      as("member", [{ tool: "worklog-assistant" }]);
      const today = await load("/worklog-assistant/day");
      expect(today.routeId).toBe("/worklog-assistant/day");
      expect(today.router.state.matches.at(-1)?.search).toEqual({});
      for (const date of ["2026-12-10", "hom-nay", "2026-02-30", ""]) {
        as("member", [{ tool: "worklog-assistant" }]);
        const r = await load(`/worklog-assistant/day?date=${encodeURIComponent(date)}`);
        expect(r.routeId, date).toBe("/worklog-assistant/day");
        expect(r.router.state.matches.at(-1)?.search, date).toEqual({ date });
      }
      as("member", [{ tool: "worklog-assistant" }]);
      const digits = await load("/worklog-assistant/day?date=20261210");
      expect(digits.router.state.matches.at(-1)?.search).toEqual({ date: 20261210 });
      expect(today.router.buildLocation({ to: "/worklog-assistant/day", search: { date: "2026-12-10" } }).href).toBe("/worklog-assistant/day?date=2026-12-10");
      expect(today.router.buildLocation({ to: "/worklog-assistant/day", search: {} }).href).toBe("/worklog-assistant/day");
    } finally {
      queryClient.clear();
    }
  });

  it("091 URL: /worklog-assistant/calendar, `?month=`/`?week=` giữ nguyên văn (server quyết đúng/sai), link không viết lại", async () => {
    try {
      as("member", [{ tool: "worklog-assistant" }]);
      const current = await load("/worklog-assistant/calendar");
      expect(current.routeId).toBe("/worklog-assistant/calendar");
      expect(current.router.state.matches.at(-1)?.search).toEqual({});
      for (const [key, value] of [["month", "2026-12"], ["month", "2026-13"], ["week", "2026-02-30"], ["week", "2026-12-11"]] as const) {
        as("member", [{ tool: "worklog-assistant" }]);
        const r = await load(`/worklog-assistant/calendar?${key}=${value}`);
        expect(r.routeId, value).toBe("/worklog-assistant/calendar");
        expect(r.router.state.matches.at(-1)?.search, value).toEqual({ [key]: value });
        expect(r.router.state.location.href, value).toBe(`/worklog-assistant/calendar?${key}=${value}`);
      }
      expect(current.router.buildLocation({ to: "/worklog-assistant/calendar", search: { month: "2026-12" } }).href).toBe("/worklog-assistant/calendar?month=2026-12");
      expect(current.router.buildLocation({ to: "/worklog-assistant/calendar", search: { week: "2026-12-11" } }).href).toBe("/worklog-assistant/calendar?week=2026-12-11");
      expect(current.router.buildLocation({ to: "/worklog-assistant/calendar", search: {} }).href).toBe("/worklog-assistant/calendar");
    } finally {
      queryClient.clear();
    }
  });

  it("093 URL: /worklog-assistant/rules (member được cấp tool, không search param)", async () => {
    try {
      as("member", [{ tool: "worklog-assistant" }]);
      const r = await load("/worklog-assistant/rules");
      expect(r.routeId).toBe("/worklog-assistant/rules");
      expect(errorOf(r.router)).toBeUndefined();
      expect(r.router.buildLocation({ to: "/worklog-assistant/rules" }).href).toBe("/worklog-assistant/rules");
    } finally {
      queryClient.clear();
    }
  });

  it("094 URL: /worklog-assistant/rules?set= giữ nguyên văn (trang quyết đúng/sai), link tới bộ dùng id dạng số → ?set=<id>", async () => {
    try {
      for (const [raw, search] of [["5", { set: 5 }], ["abc", { set: "abc" }], ["", { set: "" }]] as const) {
        as("member", [{ tool: "worklog-assistant" }]);
        const r = await load(`/worklog-assistant/rules?set=${raw}`);
        expect(r.routeId, raw).toBe("/worklog-assistant/rules");
        expect(errorOf(r.router), raw).toBeUndefined();
        expect(r.router.state.matches.at(-1)?.search, raw).toEqual(search);
        expect(r.router.state.location.href, raw).toBe(`/worklog-assistant/rules?set=${raw}`);
      }
      as("member", [{ tool: "worklog-assistant" }]);
      const r = await load("/worklog-assistant/rules");
      expect(r.router.state.matches.at(-1)?.search).toEqual({});
      expect(r.router.buildLocation({ to: "/worklog-assistant/rules", search: { set: 12 } }).href).toBe("/worklog-assistant/rules?set=12");
      expect(r.router.buildLocation({ to: "/worklog-assistant/rules", search: {} }).href).toBe("/worklog-assistant/rules");
    } finally {
      queryClient.clear();
    }
  });

  it("100 URL: /worklog-assistant/shared-rules, `?set=` giữ nguyên văn như trang bộ rule, link tới chi tiết → ?set=<id>", async () => {
    try {
      as("member", [{ tool: "worklog-assistant" }]);
      const list = await load("/worklog-assistant/shared-rules");
      expect(list.routeId).toBe("/worklog-assistant/shared-rules");
      expect(errorOf(list.router)).toBeUndefined();
      expect(list.router.state.matches.at(-1)?.search).toEqual({});
      for (const [raw, search] of [["7", { set: 7 }], ["abc", { set: "abc" }]] as const) {
        as("member", [{ tool: "worklog-assistant" }]);
        const r = await load(`/worklog-assistant/shared-rules?set=${raw}`);
        expect(r.routeId, raw).toBe("/worklog-assistant/shared-rules");
        expect(r.router.state.matches.at(-1)?.search, raw).toEqual(search);
        expect(r.router.state.location.href, raw).toBe(`/worklog-assistant/shared-rules?set=${raw}`);
      }
      expect(list.router.buildLocation({ to: "/worklog-assistant/shared-rules", search: { set: 3 } }).href).toBe("/worklog-assistant/shared-rules?set=3");
      as("member", [{ tool: "translator", projects: ["org:fake/1"] }]);
      const denied = await load("/worklog-assistant/shared-rules");
      expect(errorOf(denied.router)).toBeInstanceOf(ToolAccessDenied);
    } finally {
      queryClient.clear();
    }
  });

  it("AC-3 member không được cấp tool → ToolAccessDenied ở mọi route của tool, URL giữ nguyên, không gọi API", async () => {
    for (const path of ["/worklog-assistant", "/worklog-assistant/day", "/worklog-assistant/calendar", "/worklog-assistant/admin", "/worklog-assistant/rules"]) {
      as("member", [{ tool: "translator", projects: ["org:fake/1"] }]);
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      try {
        const { router } = await load(path);
        expect(errorOf(router), path).toBeInstanceOf(ToolAccessDenied);
        expect(router.state.location.pathname).toBe(path);
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        queryClient.clear();
      }
    }
  });

  it("AC-4 member được cấp tool mở /worklog-assistant/admin → AdminOnlyDenied; /worklog-assistant qua", async () => {
    try {
      as("member", [{ tool: "worklog-assistant" }]);
      const admin = await load("/worklog-assistant/admin");
      expect(errorOf(admin.router)).toBeInstanceOf(AdminOnlyDenied);
      as("member", [{ tool: "worklog-assistant" }]);
      const home = await load("/worklog-assistant");
      expect(errorOf(home.router)).toBeUndefined();
      expect(home.routeId).toBe("/worklog-assistant");
    } finally {
      queryClient.clear();
    }
  });

  it("AC-7 guard của /: member chỉ có Worklog Assistant → redirect (thay URL) tới /worklog-assistant/day (192), không gọi API", async () => {
    // router.load() không có RouterProvider không đi theo redirect, nên gọi thẳng guard đã đăng ký cho route gốc.
    as("member", [{ tool: "worklog-assistant" }]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const thrown = await landingGuard(queryClient, "/", tools).then(() => null, (e: unknown) => e);
      expect(isRedirect(thrown)).toBe(true);
      expect((thrown as { options: { to?: string; replace?: boolean } }).options).toMatchObject({ to: "/worklog-assistant/day", replace: true });
      await expect(landingGuard(queryClient, "/backlog", tools)).resolves.toBeUndefined();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      queryClient.clear();
    }
  });

  it("AC-7 guard của /: giữ / cho admin, member có translator, member không tool", async () => {
    try {
      const cases: Array<["admin" | "member", Array<{ tool: string; projects?: string[] }>]> = [
        ["admin", []],
        ["member", [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant" }]],
        ["member", []],
      ];
      for (const [role, granted] of cases) {
        as(role, granted);
        await expect(landingGuard(queryClient, "/", tools)).resolves.toBeUndefined();
        queryClient.clear();
      }
    } finally {
      queryClient.clear();
    }
  });

  it("AC-7 / giữ nguyên: member có translator ở Inbox; member không tool thấy trang chưa có tool (030)", async () => {
    try {
      as("member", [{ tool: "translator", projects: ["org:fake/1"] }, { tool: "worklog-assistant" }]);
      expect((await load("/")).routeId).toBe("/");
      queryClient.clear();
      as("member", []);
      const { router } = await load("/");
      expect(router.state.location.pathname).toBe("/");
      expect(errorOf(router)).toBeInstanceOf(ToolAccessDenied);
    } finally {
      queryClient.clear();
    }
  });
});
