import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guardTarget, readOnboarding } from "./onboarding-guard.ts";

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
