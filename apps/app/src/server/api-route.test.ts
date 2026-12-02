import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApiRouter } from "./api-route.ts";
import { createAppWithApiTable } from "./app.ts";

describe("createApiRouter", () => {
  it("đăng ký route và ghi bảng metadata", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    api.route("POST", "/api/x", { tool: "translator", access: "write" }, (c) => c.json({ ok: true }));
    expect(api.table).toEqual([{ method: "POST", path: "/api/x", tool: "translator", access: "write" }]);
    expect((await app.request("/api/x", { method: "POST" })).status).toBe(200);
  });

  it("GET phải là read, read phải là GET", () => {
    const api = createApiRouter(new Hono());
    const h = () => new Response();
    expect(() => api.route("GET", "/api/a", { tool: "t", access: "write" }, h)).toThrow(/GET phải là read/);
    expect(() => api.route("POST", "/api/a", { tool: "t", access: "read" }, h)).toThrow(/GET phải là read/);
  });

  it("chỉ nhận đường /api/", () => {
    const api = createApiRouter(new Hono());
    expect(() => api.route("GET", "/x", { tool: "t", access: "read" }, () => new Response())).toThrow(/\/api\//);
  });
});

describe("mọi route /api/* của app có metadata quyền", () => {
  it("route Hono dưới /api/ (trừ catch-all 404) đều nằm trong bảng metadata", () => {
    const { app, apiTable } = createAppWithApiTable(buildDeps("fake"));
    const declared = new Set(apiTable.map((r) => `${r.method} ${r.path}`));
    const registered = app.routes
      .filter((r) => r.path.startsWith("/api/") && r.path !== "/api/*" && r.method !== "ALL")
      .map((r) => `${r.method} ${r.path}`);
    expect(registered.length).toBeGreaterThan(0);
    expect(registered.filter((r) => !declared.has(r))).toEqual([]);
  });

  it("bảng hiện tại", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.map((r) => [r.method, r.path, r.tool, r.access])).toEqual([
      ["GET", "/api/health", "app", "read"],
      ["GET", "/api/issues", "translator", "read"],
      ["GET", "/api/issues/:id", "translator", "read"],
    ]);
  });
});
