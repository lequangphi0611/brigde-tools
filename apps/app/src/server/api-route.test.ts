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
    expect((await app.request("/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
  });

  it("route write chỉ nhận Content-Type application/json (415, handler không chạy)", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    let calls = 0;
    api.route("POST", "/api/x", { tool: "translator", access: "write" }, (c) => (calls++, c.json({ ok: true })));
    for (const headers of [{}, { "content-type": "application/x-www-form-urlencoded" }, { "content-type": "text/plain" }]) {
      const res = await app.request("/api/x", { method: "POST", headers, body: "a=b" });
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    }
    expect(calls).toBe(0);
    expect((await app.request("/api/x", { method: "POST", headers: { "content-type": "Application/JSON; charset=utf-8" }, body: "{}" })).status).toBe(200);
  });

  it("GET phải là read, read phải là GET", () => {
    const api = createApiRouter(new Hono());
    const h = () => new Response();
    expect(() => api.route("GET", "/api/a", { tool: "t", access: "write" }, h)).toThrow(/GET phải là read/);
    expect(() => api.route("POST", "/api/a", { tool: "t", access: "read" }, h)).toThrow(/GET phải là read/);
  });

  it("public chỉ cho tool app (029 AC-11)", () => {
    const api = createApiRouter(new Hono());
    const h = () => new Response();
    expect(() => api.route("GET", "/api/a", { tool: "translator", access: "read", public: true }, h)).toThrow(/public/);
    expect(() => api.route("GET", "/api/a", { tool: "app", access: "read", public: true }, h)).not.toThrow();
  });

  it("guard chặn route không public, route public qua; guard chạy trước kiểm Content-Type (029 D-5)", async () => {
    const app = new Hono();
    const api = createApiRouter(app, { guard: (c, route) => (route.public ? null : c.json({ error: "unauthenticated" }, 401)) });
    api.route("GET", "/api/open", { tool: "app", access: "read", public: true }, (c) => c.json({ ok: true }));
    api.route("GET", "/api/closed", { tool: "app", access: "read" }, (c) => c.json({ ok: true }));
    api.route("POST", "/api/closed", { tool: "app", access: "write" }, (c) => c.json({ ok: true }));
    expect((await app.request("/api/open")).status).toBe(200);
    expect((await app.request("/api/closed")).status).toBe(401);
    expect((await app.request("/api/closed", { method: "POST" })).status).toBe(401);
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
    expect(apiTable.map((r) => [r.method, r.path, r.tool, r.access, r.public === true ? "public" : ""])).toEqual([
      ["GET", "/api/health", "app", "read", "public"],
      ["GET", "/api/session", "app", "read", "public"],
      ["POST", "/api/session", "app", "write", "public"],
      ["DELETE", "/api/session", "app", "write", ""],
      ["GET", "/api/setup", "app", "read", "public"],
      ["POST", "/api/setup", "app", "write", "public"],
      ["PUT", "/api/account/password", "app", "write", ""],
      ["GET", "/api/issues", "translator", "read", ""],
      ["GET", "/api/issues/:id", "translator", "read", ""],
      ["POST", "/api/issues/:id/translate-now", "translator", "write", ""],
      ["GET", "/api/unread", "translator", "read", ""],
      ["POST", "/api/issues/:id/read", "translator", "write", ""],
      ["POST", "/api/issues/:id/unread", "translator", "write", ""],
      ["POST", "/api/unread/mark-all-read", "translator", "write", ""],
      ["POST", "/api/issues/:id/relisten", "translator", "write", ""],
      ["GET", "/api/queue", "translator", "read", ""],
      ["POST", "/api/issues/:id/cancel-translation", "translator", "write", ""],
      ["POST", "/api/queue/jobs/:jobId/retry", "translator", "write", ""],
      ["POST", "/api/queue/pause", "translator", "write", ""],
      ["POST", "/api/queue/resume", "translator", "write", ""],
      ["POST", "/api/issues/open-by-url", "translator", "write", ""],
      ["POST", "/api/issues/:id/load", "translator", "write", ""],
      ["GET", "/api/backlog", "translator", "read", ""],
      ["GET", "/api/onboarding", "translator", "read", ""],
      ["GET", "/api/status", "translator", "read", ""],
      ["GET", "/api/status/summary", "translator", "read", ""],
      ["POST", "/api/status/checks", "translator", "write", ""],
      ["POST", "/api/projects/inspect", "translator", "write", ""],
      ["POST", "/api/projects", "translator", "write", ""],
      ["GET", "/api/viewing-project", "translator", "read", ""],
      ["PUT", "/api/viewing-project", "translator", "write", ""],
    ]);
  });
});
