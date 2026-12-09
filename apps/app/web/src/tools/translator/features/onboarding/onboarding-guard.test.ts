import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionQueryKey } from "../../../../shared/api/viewer-role.ts";
import { guardTarget, readOnboarding, readOnboardingForAdmin } from "./onboarding-guard.ts";

describe("guardTarget", () => {
  const none = { hasProject: false, configFile: "/c.json" };
  const has = { hasProject: true, configFile: "/c.json" };
  it("chưa có project: / sang /onboarding, /onboarding ở lại", () => {
    expect(guardTarget("/", none)).toBe("/onboarding");
    expect(guardTarget("/onboarding", none)).toBeNull();
  });
  it("/backlog: chưa có project sang /onboarding, đã có thì ở lại, không đọc được thì ở lại", () => {
    expect(guardTarget("/backlog", none)).toBe("/onboarding");
    expect(guardTarget("/backlog", has)).toBeNull();
    expect(guardTarget("/backlog", null)).toBeNull();
  });
  it("đã có project: /onboarding về /, / ở lại", () => {
    expect(guardTarget("/onboarding", has)).toBe("/");
    expect(guardTarget("/", has)).toBeNull();
  });
  it("không đọc được trạng thái: fail open, không chuyển", () => {
    expect(guardTarget("/", null)).toBeNull();
    expect(guardTarget("/onboarding", null)).toBeNull();
  });
});

describe("readOnboarding", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("trả DTO khi server ok", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ hasProject: false, configFile: null }), { status: 200 }));
    expect(await readOnboarding(new QueryClient())).toEqual({ hasProject: false, configFile: null });
  });
  it("lỗi mạng hoặc 5xx → null", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("net"); });
    expect(await readOnboarding(new QueryClient())).toBeNull();
    vi.stubGlobal("fetch", async () => new Response("x", { status: 500 }));
    expect(await readOnboarding(new QueryClient())).toBeNull();
  });
});

describe("031 AC-8 readOnboardingForAdmin", () => {
  afterEach(() => vi.unstubAllGlobals());
  const session = (role: string) => ({ state: "authenticated", user: { username: "x", role } });
  it("member hoặc chưa biết phiên: không gọi API, null", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const member = new QueryClient();
    member.setQueryData(sessionQueryKey, session("member"));
    expect(await readOnboardingForAdmin(member)).toBeNull();
    expect(await readOnboardingForAdmin(new QueryClient())).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("admin: như readOnboarding", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ hasProject: false, configFile: null }), { status: 200 }));
    const admin = new QueryClient();
    admin.setQueryData(sessionQueryKey, session("admin"));
    expect(await readOnboardingForAdmin(admin)).toEqual({ hasProject: false, configFile: null });
  });
});
