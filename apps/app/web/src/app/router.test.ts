import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { issuePanelNav } from "../tools/translator/features/issue-reader/index.ts";
import { AdminOnlyDenied, ToolAccessDenied } from "../shared/router/tool-guard.ts";
import { sessionQueryKey } from "./identity/api.ts";
import { queryClient } from "./query-client.ts";
import { translatorRoutes } from "../tools/translator/routes.ts";
import { routeTree } from "./router.tsx";

async function load(path: string) {
  const router = createRouter({ routeTree, context: { queryClient }, history: createMemoryHistory({ initialEntries: [path] }) });
  await router.load();
  const leaf = router.state.matches.at(-1);
  // Khớp trọn đường: route lá tiêu hết pathname (TanStack khớp mờ rồi hiện trang không tìm thấy khi còn thừa đoạn).
  const fullMatch = leaf !== undefined && leaf.pathname === router.state.location.pathname ? leaf : undefined;
  return { router, routeId: fullMatch?.routeId, params: fullMatch?.params as Record<string, string> | undefined };
}

describe("route của Issue Translator (URL đã khoá bởi toast ADR-0005 và e2e 008)", () => {
  it("/ là Inbox", async () => {
    expect((await load("/")).routeId).toBe("/");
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
  it("member: /onboarding và /projects/new là trang chỉ admin", async () => {
    for (const path of ["/onboarding", "/projects/new"]) {
      queryClient.clear();
      session("member");
      const { router } = await load(path);
      expect(router.state.matches.at(-1)?.error).toBeInstanceOf(AdminOnlyDenied);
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
