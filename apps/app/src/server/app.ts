import { Hono } from "hono";
import { z } from "zod";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Deps } from "../composition-root.ts";
import { testHarnessRoutes } from "../test-harness/routes.ts";
import { createApiRouter, type ApiRouteEntry } from "./api-route.ts";
import { currentViewer } from "./viewer.ts";

/**
 * Host được phép (ADR-0014, chống DNS rebinding). Hằng số một chỗ để mở rộng sau; so khớp phần hostname, bỏ cổng.
 * IPv6 giữ cả dấu ngoặc như trong header Host.
 */
export const ALLOWED_HOSTNAMES: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

/** Content-Security-Policy cho response HTML (ADR-0014). */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' http: https: data:; style-src 'self' 'unsafe-inline'";

function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end === -1 ? h : h.slice(0, end + 1);
  }
  const colon = h.indexOf(":");
  return colon === -1 ? h : h.slice(0, colon);
}

/** `upTo` của lệnh đánh dấu đã đọc (006b): mốc ISO mà UI đã hiển thị. */
const isoInstant = z.string().datetime({ offset: true });
const markReadBody = z.object({ upTo: isoInstant.nullable() });
const markAllReadBody = z.object({ upTo: isoInstant });

/** `GET /api/backlog` (023): `project` là số hiệu nguyên dương, `state` ∈ open|closed|all. */
const backlogQuery = z.object({
  project: z.string().regex(/^[1-9][0-9]{0,8}$/).optional(),
  state: z.enum(["open", "closed", "all"]).optional(),
  q: z.string().max(200).optional(),
});

/** `GET /api/issues` (010): `state` ∈ open|closed|all, `project` là số hiệu nguyên dương, `q` tối đa 200 ký tự. */
const issuesQuery = z.object({
  state: z.enum(["open", "closed", "all"]).optional(),
  project: z.string().regex(/^[1-9][0-9]{0,8}$/).optional(),
  q: z.string().max(200).optional(),
});

/** `PUT /api/viewing-project` (048): `project` là số hiệu nguyên dương. */
const viewingProjectBody = z.object({ project: z.number().int().positive() });

const openByUrlBody = z.object({ url: z.string() });

// Wizard thêm project (013b, Q-6).
const inspectProjectBody = z.object({ url: z.string().min(1).max(2000) });
const addProjectBody = z.object({
  url: z.string().min(1).max(2000),
  statusField: z.string().min(1).max(100).nullable(),
  closedStatuses: z.array(z.string().min(1).max(100)).max(50),
});

export function createApp(deps: Deps) {
  return createAppWithApiTable(deps).app;
}

/** Như `createApp`, kèm bảng route `/api/*` đã khai báo (test kiểm mọi route có metadata quyền). */
export function createAppWithApiTable(deps: Deps): { app: Hono; apiTable: readonly ApiRouteEntry[] } {
  const app = new Hono();

  // Kiểm Host cho mọi request. Server node luôn có Host; khi không có (vd. test gọi `app.request`) dùng host của URL.
  app.use("*", async (c, next) => {
    const host = c.req.header("host") ?? new URL(c.req.url).host;
    if (!ALLOWED_HOSTNAMES.includes(hostnameOf(host))) return c.json({ error: "forbidden_host" }, 403);
    await next();
  });

  // CSP cho mọi response (có nghĩa với HTML: trang và index.html dự phòng; vô hại với JSON/asset, và không phụ thuộc web/dist đã build).
  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  });

  // Mọi route /api/* khai báo { tool, access } (ADR-0017). Không đổi URL đã có: e2e đã khoá phụ thuộc vào chúng.
  const api = createApiRouter(app);
  api.route("GET", "/api/health", { tool: "app", access: "read" }, (c) => c.json({ ok: true }));
  api.route("GET", "/api/issues", { tool: "translator", access: "read" }, (c) => {
    const parsed = issuesQuery.safeParse({ state: c.req.query("state"), project: c.req.query("project"), q: c.req.query("q") });
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    return c.json(
      deps.queries.issueList.list({
        viewer: currentViewer(c),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.project !== undefined ? { project: Number(parsed.data.project) } : {}),
        ...(parsed.data.q !== undefined ? { q: parsed.data.q } : {}),
      }),
    );
  });
  api.route("GET", "/api/issues/:id", { tool: "translator", access: "read" }, (c) => {
    const id = c.req.param("id");
    const view = id === undefined ? undefined : deps.queries.issuePage.get(id);
    return view ? c.json(view) : c.json({ error: "issue_not_found" }, 404);
  });
  api.route("POST", "/api/issues/:id/translate-now", { tool: "translator", access: "write" }, (c) => {
    const id = c.req.param("id");
    const result = id === undefined ? ({ kind: "issue_not_found" } as const) : deps.translateNow(id);
    return result.kind === "queued" ? c.json({ queued: result.count }) : c.json({ error: "issue_not_found" }, 404);
  });
  // Đã đọc / chưa đọc + chuông (006b). GET không đổi dữ liệu; đánh dấu là POST riêng.
  api.route("GET", "/api/unread", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.unread.get()));
  api.route("POST", "/api/issues/:id/read", { tool: "translator", access: "write" }, async (c) => {
    const body = markReadBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.readState.markRead.run(c.req.param("id") ?? "", body.data.upTo);
    return result.kind === "ok" ? c.json({ unread: result.unread }) : c.json({ error: result.kind }, result.kind === "issue_not_found" ? 404 : 409);
  });
  api.route("POST", "/api/issues/:id/unread", { tool: "translator", access: "write" }, (c) => {
    const result = deps.readState.markUnread.run(c.req.param("id") ?? "");
    return result.kind === "ok" ? c.json({ unread: true }) : c.json({ error: result.kind }, result.kind === "issue_not_found" ? 404 : 409);
  });
  api.route("POST", "/api/unread/mark-all-read", { tool: "translator", access: "write" }, async (c) => {
    const body = markAllReadBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    return c.json(deps.readState.markAllRead.run(body.data.upTo));
  });
  // Theo dõi lại issue đã huỷ dịch (006b). Không event, không dịch bù.
  api.route("POST", "/api/issues/:id/relisten", { tool: "translator", access: "write" }, (c) => {
    const result = deps.readState.relisten.run(c.req.param("id") ?? "");
    return result.kind === "ok" ? c.json({ listening: true }) : c.json({ error: "issue_not_found" }, 404);
  });
  // Hàng đợi dịch (006b). GET không đổi dữ liệu; huỷ / dịch lại / tạm dừng / bật lại là POST riêng.
  api.route("GET", "/api/queue", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.queue.get()));
  api.route("POST", "/api/issues/:id/cancel-translation", { tool: "translator", access: "write" }, (c) => {
    const result = deps.queue.cancelIssueTranslation(c.req.param("id") ?? "");
    return result.kind === "ok"
      ? c.json({ cancelledQueued: result.cancelledQueued, cancelledRunning: result.cancelledRunning })
      : c.json({ error: "issue_not_found" }, 404);
  });
  api.route("POST", "/api/queue/jobs/:jobId/retry", { tool: "translator", access: "write" }, (c) => {
    const raw = c.req.param("jobId") ?? "";
    if (!/^[0-9]+$/.test(raw)) return c.json({ error: "invalid_input" }, 400);
    const result = deps.queue.retryFailedJob(Number(raw));
    return result === "ok" ? c.json({ retried: true }) : c.json({ error: result === "not_found" ? "job_not_found" : "job_not_failed" }, result === "not_found" ? 404 : 409);
  });
  api.route("POST", "/api/queue/pause", { tool: "translator", access: "write" }, (c) => {
    deps.queue.pause();
    return c.json({ paused: true });
  });
  api.route("POST", "/api/queue/resume", { tool: "translator", access: "write" }, (c) => {
    deps.queue.resume();
    return c.json({ paused: false });
  });
  api.route("POST", "/api/issues/open-by-url", { tool: "translator", access: "write" }, async (c) => {
    const body = openByUrlBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await deps.openIssueByUrl(body.data.url);
    switch (result.kind) {
      case "opened":
        return c.json({ issueId: result.issueId });
      case "invalid_url":
        return c.json({ error: result.reason }, 400);
      case "issue_not_found":
        return c.json({ error: "issue_not_found" }, 404);
      case "issue_not_on_board":
        return c.json({ error: "issue_not_on_board" }, 409);
      case "github_failed":
        return c.json({ error: "github_failed", reason: result.reason }, 502);
    }
  });
  // Tải nội dung issue chỉ có mốc từ backlog (023, ADR-0022): theo node id.
  api.route("POST", "/api/issues/:id/load", { tool: "translator", access: "write" }, async (c) => {
    const result = await deps.loadIssue(c.req.param("id") ?? "");
    switch (result.kind) {
      case "opened":
        return c.json({ issueId: result.issueId });
      case "issue_not_found":
        return c.json({ error: "issue_not_found" }, 404);
      case "issue_unavailable":
        return c.json({ error: "issue_unavailable" }, 404);
      case "github_failed":
        return c.json({ error: "github_failed", reason: result.reason }, 502);
    }
  });
  api.route("GET", "/api/backlog", { tool: "translator", access: "read" }, (c) => {
    const parsed = backlogQuery.safeParse({ project: c.req.query("project"), state: c.req.query("state"), q: c.req.query("q") });
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    return c.json(
      deps.queries.backlog.get({
        viewer: currentViewer(c),
        ...(parsed.data.project !== undefined ? { project: Number(parsed.data.project) } : {}),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.q !== undefined ? { q: parsed.data.q } : {}),
      }),
    );
  });
  // Màn onboarding + guard `/` (022): chỉ đọc cấu hình.
  api.route("GET", "/api/onboarding", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.onboarding.get()));
  // Trang tình trạng (009). GET không bao giờ kích hoạt kiểm (spawn); chỉ POST (write) mới chạy.
  api.route("GET", "/api/status", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.status.get()));
  api.route("GET", "/api/status/summary", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.status.summary()));
  api.route("POST", "/api/status/checks", { tool: "translator", access: "write" }, async (c) => {
    await deps.checkEnvironment(); // không bao giờ reject
    return c.json(deps.queries.status.environment());
  });
  // Wizard thêm project (013b, ADR-0023). `inspect` là POST dù không ghi DB: nó chạy lệnh ngoài theo yêu cầu (như `status/checks`).
  api.route("POST", "/api/projects/inspect", { tool: "translator", access: "write" }, async (c) => {
    const body = inspectProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await deps.inspectProject(body.data.url);
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "already_tracked":
        return c.json({ error: "already_tracked", seq: result.seq, source: result.source }, 409);
      case "github_failed":
        return result.reason === "project_not_found" ? c.json({ error: "project_not_found" }, 404) : c.json({ error: "github_failed", reason: result.reason }, 502);
      case "ok": {
        const { ref, description, suggestion } = result;
        return c.json({
          project: { owner: ref.owner, ownerType: ref.ownerType, number: ref.number, title: description.title },
          itemCount: description.itemCount,
          sample: description.sample,
          fields: description.singleSelectFields.map((f) => ({ name: f.name, options: f.options.map((o) => o.name) })),
          suggestion,
        });
      }
    }
  });
  api.route("POST", "/api/projects", { tool: "translator", access: "write" }, async (c) => {
    const body = addProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.addProject(body.data);
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "already_tracked":
        return c.json({ error: "already_tracked", seq: result.seq, source: result.source }, 409);
      case "added":
        return c.json({ seq: result.seq, reactivated: result.reactivated });
    }
  });
  // Project đang xem (048, ADR-0029): lưu theo người xem; GET của các màn theo board đọc lại qua read model.
  api.route("GET", "/api/viewing-project", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.viewingProject.get({ viewer: currentViewer(c) })));
  api.route("PUT", "/api/viewing-project", { tool: "translator", access: "write" }, async (c) => {
    const body = viewingProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.selectViewingProject(currentViewer(c), body.data.project);
    if (result.kind === "project_not_found") return c.json({ error: "project_not_found" }, 404);
    const { seq, title, owner, ownerType, number } = result.project;
    return c.json({ project: { seq, title, owner, ownerType, number } });
  });
  // `/api/*` không khớp route nào: JSON 404, không rơi xuống index.html.
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

  if (deps.harness) app.route("/__test__", testHarnessRoutes(deps.harness));
  app.use("/*", serveStatic({ root: "./web/dist" }));
  app.get("*", serveStatic({ path: "./web/dist/index.html" }));
  return { app, apiTable: api.table };
}
