import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { afterWrites, BODY_OPTIONAL_MAX_BYTES, createApiRouter, jsonBodyOf } from "./api-route.ts";
import { createAppWithApiTable } from "./app.ts";
import { ADMIN_ONLY_TOOLS, GRANTABLE_TOOLS, KNOWN_TOOLS, SCOPED_TOOLS, SYSTEM_TOOLS } from "./tool-catalog.ts";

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

  it("030 AC-7 mức self: không đi với GET, bắt JSON (415), không public", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    const h = () => new Response();
    expect(() => api.route("PUT", "/api/a", { tool: "translator", access: "self" }, h)).not.toThrow();
    expect(() => api.route("GET", "/api/b", { tool: "translator", access: "self" }, h)).toThrow(/GET phải là read/);
    expect(() => api.route("PUT", "/api/c", { tool: "app", access: "self", public: true }, h)).toThrow(/self/);
    let calls = 0;
    api.route("PUT", "/api/x", { tool: "translator", access: "self" }, (c) => (calls++, c.json({ ok: true })));
    const res = await app.request("/api/x", { method: "PUT", body: "{}" });
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    expect(calls).toBe(0);
    expect((await app.request("/api/x", { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
  });

  it("091 D-6 bodyOptional: PUT/DELETE không thân qua khi thiếu Content-Type; có thân vẫn phải JSON; chỉ đi với PUT/DELETE", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    const h = () => new Response();
    expect(() => api.route("POST", "/api/a", { tool: "translator", access: "self", bodyOptional: true }, h)).toThrow(/bodyOptional/);
    const seen: string[] = [];
    for (const method of ["PUT", "DELETE"] as const) {
      api.route(method, "/api/x", { tool: "translator", access: "self", bodyOptional: true }, async (c) => (seen.push(`${method}:${await c.req.text()}`), c.json({ ok: true })));
    }
    api.route("PUT", "/api/y", { tool: "translator", access: "self" }, (c) => c.json({ ok: true }));
    for (const method of ["PUT", "DELETE"]) {
      expect((await app.request("/api/x", { method })).status).toBe(200);
      expect((await app.request("/api/x", { method, headers: { "content-type": "text/plain" } })).status).toBe(200);
      for (const headers of [{}, { "content-type": "text/plain" }]) {
        const res = await app.request("/api/x", { method, headers, body: "{}" });
        expect(res.status).toBe(415);
        expect(await res.json()).toEqual({ error: "unsupported_media_type" });
      }
      expect((await app.request("/api/x", { method, headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
    }
    expect(seen).toEqual(["PUT:", "PUT:", "PUT:{}", "DELETE:", "DELETE:", "DELETE:{}"]);
    expect((await app.request("/api/y", { method: "PUT" })).status).toBe(415);
  });

  it("094 review: route bodyOptional đọc thân có trần BODY_OPTIONAL_MAX_BYTES, kể cả luồng không khai Content-Length (quá trần → 400 invalid_input, handler không chạy)", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    let calls = 0;
    api.route("DELETE", "/api/z", { tool: "translator", access: "self", bodyOptional: true }, (c) => (calls++, c.json({ ok: true })));
    const big = " ".repeat(BODY_OPTIONAL_MAX_BYTES + 1);
    for (const headers of [{}, { "content-type": "application/json" }]) {
      const res = await app.request("/api/z", { method: "DELETE", headers, body: big });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
    }
    const stream = new ReadableStream<Uint8Array>({
      start(ctl) {
        ctl.enqueue(new TextEncoder().encode(big));
        ctl.close();
      },
    });
    const streamed = await app.request("/api/z", { method: "DELETE", headers: { "content-type": "application/json" }, body: stream, duplex: "half" } as RequestInit);
    expect(streamed.status).toBe(400);
    expect(calls).toBe(0);
    expect((await app.request("/api/z", { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
    expect(calls).toBe(1);
  });

  it("073 review maxBodyBytes: router đọc thân có trần trước handler (khai Content-Length, hay luồng chunked bị huỷ khi vượt) → 400 invalid_input + no-store; đúng trần qua, handler đọc bằng jsonBodyOf", async () => {
    const app = new Hono();
    const api = createApiRouter(app);
    const h = () => new Response();
    expect(() => api.route("PUT", "/api/a", { tool: "translator", access: "self", maxBodyBytes: 10, bodyOptional: true }, h)).toThrow(/bodyOptional/);
    expect(() => api.route("GET", "/api/b", { tool: "translator", access: "read", maxBodyBytes: 10 }, h)).toThrow(/maxBodyBytes/);
    expect(() => api.route("PUT", "/api/c", { tool: "translator", access: "self", maxBodyBytes: 0 }, h)).toThrow(/maxBodyBytes/);
    const seen: unknown[] = [];
    const MAX = 64;
    api.route("POST", "/api/x", { tool: "translator", access: "self", maxBodyBytes: MAX }, async (c) => (seen.push(await jsonBodyOf(c)), c.json({ ok: true })));
    const JSON_HEADERS = { "content-type": "application/json" };
    const atCap = `{"a":1${" ".repeat(MAX - 7)}}`;
    expect(new TextEncoder().encode(atCap).byteLength).toBe(MAX);
    expect((await app.request("/api/x", { method: "POST", headers: JSON_HEADERS, body: atCap })).status).toBe(200);
    expect((await app.request("/api/x", { method: "POST", headers: JSON_HEADERS, body: "{bad" })).status).toBe(200);
    expect(seen).toEqual([{ a: 1 }, undefined]);
    const rejected = async (res: Response) => [res.status, res.headers.get("cache-control"), await res.json()];
    const over = [400, "no-store", { error: "invalid_input" }];
    expect(await rejected(await app.request("/api/x", { method: "POST", headers: JSON_HEADERS, body: `${atCap} ` }))).toEqual(over);
    expect(await rejected(await app.request("/api/x", { method: "POST", headers: { ...JSON_HEADERS, "content-length": String(MAX + 1) }, body: "{}" }))).toEqual(over);
    let pulled = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(ctl) {
        pulled++;
        if (pulled > 100) ctl.close();
        else ctl.enqueue(new TextEncoder().encode(" ".repeat(MAX / 2)));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(await rejected(await app.request("/api/x", { method: "POST", headers: JSON_HEADERS, body: stream, duplex: "half" } as RequestInit))).toEqual(over);
    expect([cancelled, pulled < 10]).toEqual([true, true]);
    // Content-Type sai vẫn 415 trước trần.
    expect((await app.request("/api/x", { method: "POST", headers: { "content-type": "text/plain" }, body: `${atCap} ` })).status).toBe(415);
    expect(seen).toHaveLength(2);
  });

  it("030 AC-7 adminOnly chỉ đi với read", () => {
    const api = createApiRouter(new Hono());
    const h = () => new Response();
    expect(() => api.route("GET", "/api/a", { tool: "translator", access: "read", adminOnly: true }, h)).not.toThrow();
    expect(() => api.route("PUT", "/api/b", { tool: "translator", access: "self", adminOnly: true }, h)).toThrow(/adminOnly/);
    expect(() => api.route("POST", "/api/c", { tool: "translator", access: "write", adminOnly: true }, h)).toThrow(/adminOnly/);
  });

  it("116 AC-15 mức scoped: không GET, không adminOnly, không public, chỉ tool có phạm vi project", () => {
    const api = createApiRouter(new Hono(), { scopedTools: ["translator"] });
    const h = () => new Response();
    expect(() => api.route("POST", "/api/a", { tool: "translator", access: "scoped" }, h)).not.toThrow();
    expect(() => api.route("PUT", "/api/a2", { tool: "translator", access: "scoped", maxBodyBytes: 1024 }, h)).not.toThrow();
    expect(() => api.route("GET", "/api/b", { tool: "translator", access: "scoped" }, h)).toThrow(/GET phải là read/);
    expect(() => api.route("POST", "/api/c", { tool: "translator", access: "scoped", adminOnly: true }, h)).toThrow(/adminOnly/);
    expect(() => api.route("POST", "/api/d", { tool: "app", access: "scoped", public: true }, h)).toThrow(/public|scoped/);
    expect(() => api.route("POST", "/api/e", { tool: "app", access: "scoped" }, h)).toThrow(/scoped/);
    expect(() => api.route("POST", "/api/f", { tool: "admin", access: "scoped" }, h)).toThrow(/scoped/);
    expect(() => api.route("POST", "/api/g", { tool: "worklog-assistant", access: "scoped" }, h)).toThrow(/scoped/);
    // Không khai danh sách tool có phạm vi project → không route scoped nào hợp lệ.
    expect(() => createApiRouter(new Hono()).route("POST", "/api/h", { tool: "translator", access: "scoped" }, h)).toThrow(/scoped/);
  });

  it("116 AC-15 route scoped bắt JSON (415) như write", async () => {
    const app = new Hono();
    const api = createApiRouter(app, { scopedTools: ["translator"] });
    let calls = 0;
    api.route("POST", "/api/x", { tool: "translator", access: "scoped" }, (c) => (calls++, c.json({ ok: true })));
    expect((await app.request("/api/x", { method: "POST", body: "{}" })).status).toBe(415);
    expect(calls).toBe(0);
    expect((await app.request("/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
  });

  it("116 AC-15 SCOPED_TOOLS = tool cấp được có phạm vi project", () => {
    expect(SCOPED_TOOLS).toEqual(GRANTABLE_TOOLS.filter((t) => t.scope === "project").map((t) => t.id));
    expect(SCOPED_TOOLS).toEqual(["translator"]);
  });

  it("030 AC-7 knownTools: tool lạ bị từ chối lúc dựng", () => {
    const api = createApiRouter(new Hono(), { knownTools: ["app", "translator"] });
    const h = () => new Response();
    expect(() => api.route("GET", "/api/a", { tool: "khong-co", access: "read" }, h)).toThrow(/khong-co/);
    expect(() => api.route("GET", "/api/b", { tool: "app", access: "read" }, h)).not.toThrow();
    expect(() => api.route("GET", "/api/c", { tool: "translator", access: "read" }, h)).not.toThrow();
  });

  it("030 AC-7 guard nhận metadata của route", async () => {
    const seen: unknown[] = [];
    const app = new Hono();
    const api = createApiRouter(app, { guard: (_c, route) => (seen.push(route), null) });
    api.route("GET", "/api/a", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json({}));
    api.route("GET", "/api/b", { tool: "app", access: "read", public: true }, (c) => c.json({}));
    await app.request("/api/a");
    await app.request("/api/b");
    expect(seen).toEqual([
      { method: "GET", path: "/api/a", public: false, tool: "translator", access: "read", adminOnly: true },
      { method: "GET", path: "/api/b", public: true, tool: "app", access: "read", adminOnly: false },
    ]);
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

  it("030 AC-8 / 061 AC-6 / 088 AC-17 / 089 AC-23 mọi route có tool thuộc danh mục nền tảng; route adminOnly: năm của translator (031; 103 bỏ GET /api/unread; 120a thêm GET /api/projects/manage) + địa chỉ Jira (088) + liên kết Jira (089) + cấu hình Slack Catchup (173) + dọn nội dung issue đã đóng (230)", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => !KNOWN_TOOLS.includes(r.tool))).toEqual([]);
    expect(apiTable.filter((r) => r.adminOnly).map((r) => `${r.method} ${r.path} ${r.tool}`).sort()).toEqual([
      "GET /api/issue-cleanup translator",
      "GET /api/issue-cleanup/preview translator",
      "GET /api/onboarding translator",
      "GET /api/projects/manage translator",
      "GET /api/queue translator",
      "GET /api/slack-catchup/admin/settings slack-catchup",
      "GET /api/status translator",
      "GET /api/status/summary translator",
      "GET /api/worklog-assistant/admin/jira worklog-assistant",
      "GET /api/worklog-assistant/admin/links worklog-assistant",
    ]);
  });

  it("103 AC-6 GET /api/unread là read không adminOnly; ba lệnh đọc PUT mức self, ba POST cũ giữ mức write", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const find = (method: string, path: string) => apiTable.find((r) => r.method === method && r.path === path);
    expect(find("GET", "/api/unread")).toMatchObject({ tool: "translator", access: "read" });
    expect(find("GET", "/api/unread")?.adminOnly ?? false).toBe(false);
    // 104 (AC-7): GitHub login của chính người gọi; GET là `read` (route `self` không đi với GET), PUT là `self`.
    expect(find("GET", "/api/account/github-login")).toMatchObject({ tool: "app", access: "read" });
    expect(find("GET", "/api/account/github-login")?.adminOnly ?? false).toBe(false);
    expect(find("PUT", "/api/account/github-login")).toMatchObject({ tool: "app", access: "self" });
    for (const path of ["/api/issues/:id/read", "/api/issues/:id/unread", "/api/unread/mark-all-read"]) {
      expect([path, find("PUT", path)?.tool, find("PUT", path)?.access]).toEqual([path, "translator", "self"]);
      expect([path, find("POST", path)?.tool, find("POST", path)?.access]).toEqual([path, "translator", "write"]);
    }
  });

  it("106 AC-7 PUT /api/issues/:id/interest mức self (không adminOnly), không có alias POST", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const rows = apiTable.filter((r) => r.path === "/api/issues/:id/interest");
    expect(rows.map((r) => [r.method, r.tool, r.access, r.adminOnly ?? false])).toEqual([["PUT", "translator", "self", false]]);
  });

  it("111 AC-5 PUT /api/issues/:id/inbox-pin mức self (không adminOnly), không có alias POST", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const rows = apiTable.filter((r) => r.path === "/api/issues/:id/inbox-pin");
    expect(rows.map((r) => [r.method, r.tool, r.access, r.adminOnly ?? false])).toEqual([["PUT", "translator", "self", false]]);
  });

  it("058 AC-7 SYSTEM_TOOLS và không route sửa/xoá link mời", () => {
    expect(SYSTEM_TOOLS).toEqual(["admin"]);
    expect(KNOWN_TOOLS).toContain("admin");
    expect(GRANTABLE_TOOLS).toEqual([
      { id: "translator", scope: "project" },
      { id: "worklog-assistant", scope: "none" },
      { id: "todo", scope: "none" },
    ]);
    expect(KNOWN_TOOLS).toContain("worklog-assistant");
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.path.startsWith("/api/admin/invites") && ["PUT", "PATCH", "DELETE"].includes(r.method))).toEqual([]);
  });

  it("173 AC-1 tool của ADMIN_ONLY_TOOLS: route hợp lệ, không cấp được; route cấu hình của Slack Catchup chỉ đọc cho admin hoặc write; (174 AC-12, 175 AC-9, 176 AC-1, 177 AC-1) route kết nối, channel, lựa chọn, memo read hoặc self; route ghi có trần thân", () => {
    expect(ADMIN_ONLY_TOOLS).toEqual(["slack-catchup"]);
    expect(KNOWN_TOOLS).toContain("slack-catchup");
    expect(GRANTABLE_TOOLS.map((t) => t.id)).not.toContain("slack-catchup");
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const rows = apiTable.filter((r) => r.tool === "slack-catchup");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const own = !r.path.startsWith("/api/slack-catchup/admin/");
      const allowed = own ? r.access === "self" || r.access === "read" : r.access === "write" || (r.access === "read" && r.adminOnly === true);
      expect([r.path, allowed]).toEqual([r.path, true]);
      expect([r.path, r.access === "read" || r.maxBodyBytes !== undefined || r.bodyOptional === true]).toEqual([r.path, true]);
    }
  });

  it("bảng hiện tại", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.map((r) => [r.method, r.path, r.tool, r.access, r.public === true ? "public" : ""])).toEqual([
      ["GET", "/api/health", "app", "read", "public"],
      ["GET", "/api/session", "app", "read", "public"],
      ["POST", "/api/session", "app", "write", "public"],
      ["DELETE", "/api/session", "app", "self", ""],
      ["GET", "/api/setup", "app", "read", "public"],
      ["POST", "/api/setup", "app", "write", "public"],
      ["GET", "/api/account/github-login", "app", "read", ""],
      ["PUT", "/api/account/github-login", "app", "self", ""],
      ["PUT", "/api/account/password", "app", "self", ""],
      ["GET", "/api/events", "app", "read", ""],
      ["GET", "/api/admin/grantable-tools", "admin", "read", ""],
      ["GET", "/api/admin/invites", "admin", "read", ""],
      ["POST", "/api/admin/invites", "admin", "write", ""],
      ["POST", "/api/admin/invites/:id/stop", "admin", "write", ""],
      ["GET", "/api/admin/members", "admin", "read", ""],
      ["POST", "/api/admin/members/grants", "admin", "write", ""],
      ["PUT", "/api/admin/members/:id/access", "admin", "write", ""],
      ["POST", "/api/admin/members/:id/lock", "admin", "write", ""],
      ["POST", "/api/admin/members/:id/unlock", "admin", "write", ""],
      ["POST", "/api/admin/members/:id/reset-password", "admin", "write", ""],
      ["PUT", "/api/admin/members/:id/username", "admin", "write", ""],
      ["PUT", "/api/admin/members/:id/role", "admin", "write", ""],
      ["GET", "/api/admin/ai-settings", "admin", "read", ""],
      ["PUT", "/api/admin/ai-settings/base-url", "admin", "write", ""],
      ["PUT", "/api/admin/ai-settings/app-key", "admin", "write", ""],
      ["POST", "/api/admin/ai-settings/check", "admin", "write", ""],
      ["DELETE", "/api/admin/ai-settings/app-key", "admin", "write", ""],
      ["GET", "/api/admin/ai-settings/provider", "admin", "read", ""],
      ["PUT", "/api/admin/ai-settings/provider", "admin", "write", ""],
      ["GET", "/api/admin/ai-settings/shared-key-scope", "admin", "read", ""],
      ["PUT", "/api/admin/ai-settings/shared-key-scope", "admin", "write", ""],
      ["GET", "/api/account/ai-key", "app", "read", ""],
      ["PUT", "/api/account/ai-key", "app", "self", ""],
      ["DELETE", "/api/account/ai-key", "app", "self", ""],
      ["POST", "/api/account/ai-key/check", "app", "self", ""],
      ["GET", "/api/account/ai-key/in-use", "app", "read", ""],
      ["GET", "/api/whats-new", "app", "read", ""],
      ["PUT", "/api/whats-new/seen", "app", "self", ""],
      ["GET", "/api/messages/unread", "app", "read", ""],
      ["GET", "/api/messages", "app", "read", ""],
      ["PUT", "/api/messages/seen", "app", "self", ""],
      ["POST", "/api/messages/:id/ack", "app", "self", ""],
      ["GET", "/api/admin/messages/audiences", "admin", "read", ""],
      ["GET", "/api/admin/messages", "admin", "read", ""],
      ["GET", "/api/admin/messages/:id/recipients", "admin", "read", ""],
      ["POST", "/api/admin/messages", "admin", "write", ""],
      ["POST", "/api/admin/messages/:id/recall", "admin", "write", ""],
      ["POST", "/api/usage", "app", "self", ""],
      ["GET", "/api/admin/usage", "admin", "read", ""],
      ["PUT", "/api/admin/usage/thresholds", "admin", "write", ""],
      ["POST", "/api/client-errors", "app", "self", ""],
      ["GET", "/api/admin/errors", "admin", "read", ""],
      ["GET", "/api/admin/errors/people/:userId", "admin", "read", ""],
      ["GET", "/api/admin/speed", "admin", "read", ""],
      ["PUT", "/api/admin/speed/thresholds", "admin", "write", ""],
      ["GET", "/api/admin/data", "admin", "read", ""],
      ["GET", "/api/admin/attention", "admin", "read", ""],
      ["GET", "/api/admin/attention/count", "admin", "read", ""],
      ["GET", "/api/invites/:token", "app", "read", "public"],
      ["POST", "/api/invites/:token/signup", "app", "write", "public"],
      ["GET", "/api/issues", "translator", "read", ""],
      ["GET", "/api/issues/:id", "translator", "read", ""],
      ["GET", "/api/issues/:id/sub-issues", "translator", "read", ""],
      ["POST", "/api/issues/:id/translate-now", "translator", "scoped", ""],
      ["GET", "/api/unread", "translator", "read", ""],
      ["POST", "/api/issues/:id/read", "translator", "write", ""],
      ["PUT", "/api/issues/:id/read", "translator", "self", ""],
      ["POST", "/api/issues/:id/unread", "translator", "write", ""],
      ["PUT", "/api/issues/:id/unread", "translator", "self", ""],
      ["POST", "/api/unread/mark-all-read", "translator", "write", ""],
      ["PUT", "/api/unread/mark-all-read", "translator", "self", ""],
      ["PUT", "/api/issues/:id/interest", "translator", "self", ""],
      ["PUT", "/api/issues/:id/inbox-pin", "translator", "self", ""],
      ["POST", "/api/issues/:id/relisten", "translator", "write", ""],
      ["GET", "/api/queue", "translator", "read", ""],
      ["POST", "/api/issues/:id/cancel-translation", "translator", "write", ""],
      ["POST", "/api/queue/jobs/:jobId/retry", "translator", "write", ""],
      ["POST", "/api/queue/pause", "translator", "write", ""],
      ["POST", "/api/queue/resume", "translator", "write", ""],
      ["POST", "/api/issues/open-by-url", "translator", "scoped", ""],
      ["POST", "/api/issues/:id/load", "translator", "scoped", ""],
      ["GET", "/api/backlog", "translator", "read", ""],
      ["PUT", "/api/backlog/claimable-statuses", "translator", "self", ""],
      ["GET", "/api/backlog/saved-filter", "translator", "read", ""],
      ["PUT", "/api/backlog/saved-filter", "translator", "self", ""],
      ["GET", "/api/onboarding", "translator", "read", ""],
      ["GET", "/api/status", "translator", "read", ""],
      ["GET", "/api/status/summary", "translator", "read", ""],
      ["POST", "/api/status/checks", "translator", "write", ""],
      ["POST", "/api/projects/inspect", "translator", "scoped", ""],
      ["POST", "/api/projects", "translator", "scoped", ""],
      ["POST", "/api/projects/self-grant", "translator", "scoped", ""],
      ["GET", "/api/projects/member-owners", "translator", "read", ""],
      ["PUT", "/api/projects/member-owners", "translator", "write", ""],
      ["GET", "/api/projects/manage", "translator", "read", ""],
      ["PUT", "/api/projects/manage/seen", "translator", "write", ""],
      ["GET", "/api/projects/:seq/removal", "translator", "read", ""],
      ["DELETE", "/api/projects/:seq", "translator", "scoped", ""],
      ["POST", "/api/projects/:seq/close-rule/inspect", "translator", "scoped", ""],
      ["PUT", "/api/projects/:seq/close-rule", "translator", "scoped", ""],
      ["PUT", "/api/projects/:seq/restricted", "translator", "write", ""],
      ["PUT", "/api/projects/:seq/scan", "translator", "write", ""],
      ["GET", "/api/viewing-project", "translator", "read", ""],
      ["PUT", "/api/viewing-project", "translator", "self", ""],
      ["GET", "/api/issue-cleanup", "translator", "read", ""],
      ["GET", "/api/issue-cleanup/preview", "translator", "read", ""],
      ["PUT", "/api/issue-cleanup", "translator", "write", ""],
      ["GET", "/api/worklog-assistant/setup", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/admin/jira", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/jira-flavor", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/admin/jira", "worklog-assistant", "write", ""],
      ["POST", "/api/worklog-assistant/admin/jira/check", "worklog-assistant", "write", ""],
      ["GET", "/api/worklog-assistant/connection", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/connection", "worklog-assistant", "self", ""],
      ["DELETE", "/api/worklog-assistant/connection", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/connection/check", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/admin/links", "worklog-assistant", "read", ""],
      ["DELETE", "/api/worklog-assistant/admin/links/:userId", "worklog-assistant", "write", ""],
      ["GET", "/api/worklog-assistant/worklogs", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/worklogs/move", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/calendar", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/days-off/:date", "worklog-assistant", "self", ""],
      ["DELETE", "/api/worklog-assistant/days-off/:date", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/reminder", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/reminder/times", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/rules", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/rules", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/rules/instruction-review", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/rule-sets", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/rule-sets/:id", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/rule-sets", "worklog-assistant", "self", ""],
      ["PATCH", "/api/worklog-assistant/rule-sets/:id", "worklog-assistant", "self", ""],
      ["DELETE", "/api/worklog-assistant/rule-sets/:id", "worklog-assistant", "self", ""],
      ["PUT", "/api/worklog-assistant/active-rule-set", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/rule-sets/:id/share", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/rule-sets/:id/share", "worklog-assistant", "self", ""],
      ["DELETE", "/api/worklog-assistant/rule-sets/:id/share", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/rule-sets/:id/ticket-check", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/shared-rule-sets", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/shared-rule-sets/:id", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/shared-rule-sets/:id/copy", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/edit-examples", "worklog-assistant", "read", ""],
      ["DELETE", "/api/worklog-assistant/edit-examples/:id", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/chat", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/chat/messages", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/chat/new", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/drafts", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/drafts/pending", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/drafts/:date", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/drafts/move", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/drafts/hold", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/drafts/confirm-not-logged", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/auto-log/result", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/auto-log/results/dismiss", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/auto-log/results/undo", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/auto-log/schedule", "worklog-assistant", "read", ""],
      ["PUT", "/api/worklog-assistant/auto-log/schedule", "worklog-assistant", "self", ""],
      ["POST", "/api/worklog-assistant/auto-log/hint/dismiss", "worklog-assistant", "self", ""],
      ["GET", "/api/worklog-assistant/auto-log/preview", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/ticket-titles", "worklog-assistant", "read", ""],
      ["GET", "/api/worklog-assistant/log-batch/preview", "worklog-assistant", "read", ""],
      ["POST", "/api/worklog-assistant/log-batch", "worklog-assistant", "self", ""],
      ["GET", "/api/todo/board", "todo", "read", ""],
      ["GET", "/api/todo/today/open-count", "todo", "read", ""],
      ["POST", "/api/todo/stickies", "todo", "self", ""],
      ["POST", "/api/todo/stickies/:id/tasks", "todo", "self", ""],
      ["PUT", "/api/todo/tasks/:id/done", "todo", "self", ""],
      ["PATCH", "/api/todo/tasks/:id", "todo", "self", ""],
      ["PATCH", "/api/todo/stickies/:id", "todo", "self", ""],
      ["PUT", "/api/todo/tasks/:id/deleted", "todo", "self", ""],
      ["PUT", "/api/todo/stickies/:id/deleted", "todo", "self", ""],
      ["PUT", "/api/todo/tasks/:id/place", "todo", "self", ""],
      ["PUT", "/api/todo/stickies/:id/place", "todo", "self", ""],
      ["PUT", "/api/todo/today/item", "todo", "self", ""],
      ["PUT", "/api/todo/today/place", "todo", "self", ""],
      ["PUT", "/api/todo/tasks/:id/child", "todo", "self", ""],
      ["PUT", "/api/todo/stickies/:id/spot", "todo", "self", ""],
      ["PUT", "/api/todo/layout", "todo", "self", ""],
      ["PUT", "/api/todo/signals/important", "todo", "self", ""],
      ["PUT", "/api/todo/signals/due", "todo", "self", ""],
      ["PUT", "/api/todo/signals/doing", "todo", "self", ""],
      ["GET", "/api/slack-catchup/admin/settings", "slack-catchup", "read", ""],
      ["PUT", "/api/slack-catchup/admin/domain", "slack-catchup", "write", ""],
      ["POST", "/api/slack-catchup/admin/workspaces", "slack-catchup", "write", ""],
      ["DELETE", "/api/slack-catchup/admin/workspaces/:id", "slack-catchup", "write", ""],
      ["PUT", "/api/slack-catchup/admin/gateway-confirmation", "slack-catchup", "write", ""],
      ["GET", "/api/slack-catchup/connections", "slack-catchup", "read", ""],
      ["PUT", "/api/slack-catchup/connections/:workspaceId", "slack-catchup", "self", ""],
      ["POST", "/api/slack-catchup/connections/:workspaceId/check", "slack-catchup", "self", ""],
      ["DELETE", "/api/slack-catchup/connections/:workspaceId", "slack-catchup", "self", ""],
      ["GET", "/api/slack-catchup/channels", "slack-catchup", "read", ""],
      ["POST", "/api/slack-catchup/selection/check", "slack-catchup", "self", ""],
      ["GET", "/api/slack-catchup/memos/latest", "slack-catchup", "read", ""],
      ["GET", "/api/slack-catchup/memos", "slack-catchup", "read", ""],
      ["GET", "/api/slack-catchup/memos/:id", "slack-catchup", "read", ""],
      ["POST", "/api/slack-catchup/memos", "slack-catchup", "self", ""],
      ["POST", "/api/slack-catchup/memos/:id/cancel", "slack-catchup", "self", ""],
      ["DELETE", "/api/slack-catchup/memos/:id", "slack-catchup", "self", ""],
    ]);
  });

  it("116 AC-15, 117 AC-11, 118 AC-12, 120a AC-14, 120b AC-7, 119 AC-12 bảng route: đúng chín route scoped (translate-now, open-by-url, load, projects/inspect, projects, projects/self-grant, xoá projects/:seq, kiểm và sửa quy tắc đóng, theo thứ tự đăng ký); các route ghi khác của translator giữ write", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.access === "scoped").map((r) => `${r.method} ${r.path} ${r.tool}`)).toEqual([
      "POST /api/issues/:id/translate-now translator",
      "POST /api/issues/open-by-url translator",
      "POST /api/issues/:id/load translator",
      "POST /api/projects/inspect translator",
      "POST /api/projects translator",
      "POST /api/projects/self-grant translator",
      "DELETE /api/projects/:seq translator",
      "POST /api/projects/:seq/close-rule/inspect translator",
      "PUT /api/projects/:seq/close-rule translator",
    ]);
  });

  it("120a AC-14, 120b AC-7, 119 AC-12 bảng route màn project, gỡ board, quy tắc đóng, cờ hạn chế: manage read adminOnly; seen write có trần thân; removal read; DELETE scoped bodyOptional; inspect scoped có trần thân; PUT close-rule scoped; PUT restricted write có trần thân", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const rows = apiTable.filter((r) => r.path.startsWith("/api/projects/manage") || r.path.startsWith("/api/projects/:seq"));
    expect(rows.map((r) => [r.method, r.path, r.access, r.adminOnly ?? false, r.maxBodyBytes !== undefined, r.bodyOptional ?? false])).toEqual([
      ["GET", "/api/projects/manage", "read", true, false, false],
      ["PUT", "/api/projects/manage/seen", "write", false, true, false],
      ["GET", "/api/projects/:seq/removal", "read", false, false, false],
      ["DELETE", "/api/projects/:seq", "scoped", false, false, true],
      ["POST", "/api/projects/:seq/close-rule/inspect", "scoped", false, true, false],
      ["PUT", "/api/projects/:seq/close-rule", "scoped", false, false, false],
      ["PUT", "/api/projects/:seq/restricted", "write", false, true, false],
      ["PUT", "/api/projects/:seq/scan", "write", false, true, false],
    ]);
  });

  it("120b AC-7 route quy tắc đóng không che route có sẵn: PUT /api/projects/manage/seen và DELETE /api/projects/:seq vẫn tới handler 120a", async () => {
    const deps = buildDeps("fake");
    const { app } = createAppWithApiTable(deps);
    const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    const h = deps.harness!.identity.routes;
    const session = (await (await h.request("/default", { method: "POST" })).json()) as { token: string };
    const headers = { "content-type": "application/json", cookie: `${deps.identity.cookieName}=${session.token}` };
    const seen = await app.request("/api/projects/manage/seen", { method: "PUT", headers, body: JSON.stringify({ upTo: "2000-01-01T00:00:00Z" }) }, env);
    expect([seen.status, await seen.json()]).toEqual([200, { seenUpTo: "2000-01-01T00:00:00.000Z" }]);
    const removed = await app.request("/api/projects/1", { method: "DELETE", headers, body: "{}" }, env);
    expect([removed.status, await removed.json()]).toEqual([409, { error: "config_project" }]);
  });

  it("119 AC-12 route cờ hạn chế không che route có sẵn: PUT /api/projects/manage/seen vẫn tới handler 120a; PUT /api/projects/1/restricted tới handler 119", async () => {
    const deps = buildDeps("fake");
    const { app } = createAppWithApiTable(deps);
    const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    const h = deps.harness!.identity.routes;
    const session = (await (await h.request("/default", { method: "POST" })).json()) as { token: string };
    const headers = { "content-type": "application/json", cookie: `${deps.identity.cookieName}=${session.token}` };
    const seen = await app.request("/api/projects/manage/seen", { method: "PUT", headers, body: JSON.stringify({ upTo: "2000-01-01T00:00:00Z" }) }, env);
    expect([seen.status, await seen.json()]).toEqual([200, { seenUpTo: "2000-01-01T00:00:00.000Z" }]);
    const restricted = await app.request("/api/projects/1/restricted", { method: "PUT", headers, body: JSON.stringify({ restricted: true }) }, env);
    expect([restricted.status, await restricted.json()]).toEqual([200, { seq: 1, restricted: true }]);
    const manageSeen = await app.request("/api/projects/manage/restricted", { method: "PUT", headers, body: JSON.stringify({ restricted: true }) }, env);
    expect([manageSeen.status, await manageSeen.json()]).toEqual([404, { error: "project_not_found" }]);
  });

  it("118 AC-12 GET /api/projects/member-owners là read không adminOnly; PUT là write có trần thân", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const owners = apiTable.filter((r) => r.path === "/api/projects/member-owners");
    expect(owners.map((r) => [r.method, r.access, r.adminOnly ?? false, r.maxBodyBytes !== undefined])).toEqual([
      ["GET", "read", false, false],
      ["PUT", "write", false, true],
    ]);
  });

  it("091 D-6, 094 D-6, 099 D-7, 100 D-6 chỉ PUT/DELETE /api/worklog-assistant/days-off/:date, DELETE /api/worklog-assistant/rule-sets/:id, DELETE /api/worklog-assistant/rule-sets/:id/share, DELETE /api/worklog-assistant/edit-examples/:id (157) PUT /api/todo/tasks/:id/child (173) DELETE /api/slack-catchup/admin/workspaces/:id, (174) DELETE /api/slack-catchup/connections/:workspaceId và (177) DELETE /api/slack-catchup/memos/:id nhận request không thân thiếu Content-Type (bodyOptional)", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    expect(apiTable.filter((r) => r.bodyOptional).map((r) => `${r.method} ${r.path}`)).toEqual([
      "DELETE /api/projects/:seq",
      "PUT /api/worklog-assistant/days-off/:date",
      "DELETE /api/worklog-assistant/days-off/:date",
      "DELETE /api/worklog-assistant/rule-sets/:id",
      "DELETE /api/worklog-assistant/rule-sets/:id/share",
      "DELETE /api/worklog-assistant/edit-examples/:id",
      "PUT /api/todo/tasks/:id/child",
      "DELETE /api/slack-catchup/admin/workspaces/:id",
      "DELETE /api/slack-catchup/connections/:workspaceId",
      "DELETE /api/slack-catchup/memos/:id",
    ]);
  });

  it("125 AC-8 route Có gì mới: GET /api/whats-new { app, read }, PUT /api/whats-new/seen { app, self, maxBodyBytes 8192 }; không adminOnly, không public", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const rows = apiTable.filter((r) => r.path.startsWith("/api/whats-new"));
    expect(rows.map((r) => [r.method, r.path, r.tool, r.access, r.maxBodyBytes ?? null, r.adminOnly ?? false, r.public ?? false, r.bodyOptional ?? false])).toEqual([
      ["GET", "/api/whats-new", "app", "read", null, false, false, false],
      ["PUT", "/api/whats-new/seen", "app", "self", 8192, false, false, false],
    ]);
  });

  it("102 AC-12 mọi route ghi Cài đặt/Kết nối Jira đọc thân có trần byte (maxBodyBytes); GET jira-flavor là read, không adminOnly", () => {
    const { apiTable } = createAppWithApiTable(buildDeps("fake"));
    const jira = [
      "PUT /api/worklog-assistant/admin/jira",
      "POST /api/worklog-assistant/admin/jira/check",
      "PUT /api/worklog-assistant/connection",
      "DELETE /api/worklog-assistant/connection",
      "POST /api/worklog-assistant/connection/check",
      "DELETE /api/worklog-assistant/admin/links/:userId",
    ];
    const capped = apiTable.filter((r) => jira.includes(`${r.method} ${r.path}`));
    expect(capped.map((r) => `${r.method} ${r.path}`).sort()).toEqual([...jira].sort());
    for (const r of capped) expect(r.maxBodyBytes, `${r.method} ${r.path}`).toBeGreaterThan(0);
    const flavor = apiTable.find((r) => r.path === "/api/worklog-assistant/jira-flavor");
    expect(flavor).toMatchObject({ method: "GET", tool: "worklog-assistant", access: "read" });
    expect(flavor?.adminOnly ?? false).toBe(false);
  });
});

describe("220 móc sau route ghi và notUserAction", () => {
  it("móc đầu ném: móc sau vẫn chạy, response đã thành công giữ nguyên", async () => {
    const ran: string[] = [];
    const app = new Hono();
    const boom = (): void => {
      throw new Error("x");
    };
    const api = createApiRouter(app, { afterWrite: afterWrites(boom, (_c, route) => ran.push(route.path)) });
    api.route("POST", "/api/x", { tool: "todo", access: "self" }, (c) => c.json({ ok: true }, 201));
    const res = await app.request("/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect([res.status, ran]).toEqual([201, ["/api/x"]]);
  });

  it("notUserAction trên route read → ném lúc dựng", () => {
    const api = createApiRouter(new Hono());
    expect(() => api.route("GET", "/api/x", { tool: "todo", access: "read", notUserAction: true }, (c) => c.json({}))).toThrow("notUserAction");
  });
});
