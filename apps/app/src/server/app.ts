import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Deps } from "../composition-root.ts";
import { testHarnessRoutes } from "../test-harness/routes.ts";
import { registerTranslatorApi } from "../tools/translator/http/translator-api.ts";
import { createApiRouter, type ApiRouteEntry } from "./api-route.ts";
import { registerMemberApi } from "./identity/member-api.ts";
import { registerInviteApi } from "./identity/invite-api.ts";
import { registerInviteSignupApi } from "./identity/invite-signup-api.ts";
import { registerIdentityApi } from "./identity/identity-api.ts";
import { createAccessGate } from "./identity/access-gate.ts";
import { projectScopeOf } from "./access.ts";
import { createSessionGate } from "./identity/session-gate.ts";
import { KNOWN_TOOLS } from "./tool-catalog.ts";
import { currentViewer } from "./viewer.ts";
import { createRouteSignals } from "./push/route-signals.ts";
import { registerPushApi } from "./push/push-api.ts";
import { shouldCountRequest } from "./push/request-rate-meter.ts";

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

  // 052 (D-10): đếm request /api/* (trừ /api/events) cho số đo trên /status, kể cả request bị 401/403.
  app.use("*", async (c, next) => {
    if (shouldCountRequest(c.req.path)) deps.requestRateMeter.record();
    await next();
  });

  // CSP cho mọi response (có nghĩa với HTML: trang và index.html dự phòng; vô hại với JSON/asset, và không phụ thuộc web/dist đã build).
  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  });

  // Mọi route /api/* khai báo { tool, access } (ADR-0017). Không đổi URL đã có: e2e đã khoá phụ thuộc vào chúng.
  // 029 (D-5): cổng phiên cho mọi route không khai `public`; ngoại lệ probe vận hành ở `session-gate.ts` (D-11).
  // 030 (D-3): cổng phân quyền = cổng phiên + quyết định theo vai trò/quyền (403). Route không khớp chỉ qua cổng phiên.
  const sessionGate = createSessionGate(deps.identity);
  const api = createApiRouter(app, { guard: createAccessGate(deps.identity), knownTools: KNOWN_TOOLS, afterWrite: createRouteSignals(deps.pushHub) });
  // `GET /api/health` công khai (029, D-11): CLI `service` dò app + đọc `build` (khoá cũ `ok` giữ nguyên).
  api.route("GET", "/api/health", { tool: "app", access: "read", public: true }, (c) => c.json({ ok: true, app: "bridge-tools", build: deps.buildInfo() }));
  registerIdentityApi(api, deps.identity);
  // 052: luồng đẩy tín hiệu thay đổi (SSE), cùng cổng phiên/quyền như mọi /api/*.
  registerPushApi(api, { hub: deps.pushHub, ...(deps.harness ? { refuse: () => deps.harness!.push.isRefusing() } : {}) });
  // 058: khu Quản trị (tool hệ thống `admin`): link mời.
  registerInviteApi(api, deps.invites);
  // 033: màn Thành viên (tool hệ thống `admin`).
  registerMemberApi(api, deps.members);
  // 059: route công khai xem trước link và tạo tài khoản qua link mời.
  registerInviteSignupApi(api, deps.inviteSignup);
  registerTranslatorApi(api, deps, currentViewer, projectScopeOf("translator"));
  // `/api/*` không khớp route nào: JSON 404, không rơi xuống index.html.
  // Cũng qua cổng: chưa đăng nhập thì 401 chứ không lộ route nào có hay không.
  app.all("/api/*", async (c) => sessionGate(c, { method: c.req.method, public: false }) ?? c.json({ error: "not_found" }, 404));

  if (deps.harness) app.route("/__test__", testHarnessRoutes(deps.harness));
  app.use("/*", serveStatic({ root: "./web/dist" }));
  app.get("*", serveStatic({ path: "./web/dist/index.html" }));
  return { app, apiTable: api.table };
}
