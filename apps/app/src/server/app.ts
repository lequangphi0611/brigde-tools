import { Hono, type MiddlewareHandler } from "hono";
import { compress } from "hono/compress";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Deps } from "../composition-root.ts";
import { testHarnessRoutes } from "../test-harness/routes.ts";
import { registerTranslatorApi } from "../tools/translator/http/translator-api.ts";
import { registerSlackCatchupApi } from "../tools/slack-catchup/http/slack-catchup-api.ts";
import { registerCatchupChannelsApi } from "../tools/slack-catchup/http/catchup-channels-api.ts";
import { registerCatchupMemosApi } from "../tools/slack-catchup/http/catchup-memos-api.ts";
import { registerSlackConnectionApi } from "../tools/slack-catchup/http/slack-connection-api.ts";
import { registerTodoApi } from "../tools/todo/http/todo-api.ts";
import { registerWorklogAssistantApi } from "../tools/worklog-assistant/http/worklog-assistant-api.ts";
import { afterWrites, aroundAll, createApiRouter, type ApiRouteEntry } from "./api-route.ts";
import { registerAiSettingsApi } from "./ai/ai-settings-api.ts";
import { registerAccountAiKeyApi } from "./ai/account-ai-key-api.ts";
import { registerAttentionApi } from "./monitoring/attention-api.ts";
import { registerDataOverviewApi } from "./monitoring/data-overview-api.ts";
import { registerErrorApi } from "./monitoring/error-api.ts";
import { registerErrorOverviewApi } from "./monitoring/error-overview-api.ts";
import { registerSpeedOverviewApi } from "./monitoring/speed-overview-api.ts";
import { createUsageActions, registerUsageApi } from "./monitoring/usage-api.ts";
import { registerUsageOverviewApi } from "./monitoring/usage-overview-api.ts";
import { registerMessagesApi } from "./messaging/messages-api.ts";
import { registerWhatsNewApi } from "./whats-new/whats-new-api.ts";
import { registerMemberApi } from "./identity/member-api.ts";
import { registerInviteApi } from "./identity/invite-api.ts";
import { registerInviteSignupApi } from "./identity/invite-signup-api.ts";
import { registerIdentityApi } from "./identity/identity-api.ts";
import { createAccessGate } from "./identity/access-gate.ts";
import { projectScopeOf } from "./access.ts";
import { createSessionGate } from "./identity/session-gate.ts";
import { KNOWN_TOOLS, SCOPED_TOOLS } from "./tool-catalog.ts";
import { currentRequester, currentUserId, currentViewer } from "./viewer.ts";
import { createRouteSignals } from "./push/route-signals.ts";
import { registerPushApi } from "./push/push-api.ts";
import { isAllowedHost } from "../shared/infrastructure/network-mode.ts";
import { shouldCountRequest } from "./push/request-rate-meter.ts";

/** Content-Security-Policy cho response HTML (ADR-0014). */
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' http: https: data:; style-src 'self' 'unsafe-inline'";

/** Tuỳ chọn của app. `webRoot`: thư mục web đã build, tương đối với thư mục làm việc (mặc định `./web/dist`; test dùng thư mục tạm). */
export interface AppOptions {
  readonly webRoot?: string;
}

const DEFAULT_WEB_ROOT = "./web/dist";

export function createApp(deps: Deps, options: AppOptions = {}) {
  return createAppWithApiTable(deps, options).app;
}

/** Như `createApp`, kèm bảng route `/api/*` đã khai báo (test kiểm mọi route có metadata quyền). */
export function createAppWithApiTable(deps: Deps, options: AppOptions = {}): { app: Hono; apiTable: readonly ApiRouteEntry[] } {
  const app = new Hono();

  // Kiểm Host cho mọi request. HTTP/1.0 có thể không gửi Host, và test gọi `app.request` cũng không có; khi đó dùng host của URL (fallback địa chỉ bind, an toàn).
  app.use("*", async (c, next) => {
    const host = c.req.header("host") ?? new URL(c.req.url).host;
    if (!isAllowedHost(host, deps.networkMode())) return c.json({ error: "forbidden_host" }, 403);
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
  const api = createApiRouter(app, { guard: createAccessGate(deps.identity), knownTools: KNOWN_TOOLS, scopedTools: SCOPED_TOOLS, afterWrite: afterWrites(createRouteSignals(deps.pushHub), createUsageActions(deps.usage)), around: aroundAll(deps.speed.around, deps.errors.around) });
  // `GET /api/health` công khai (029, D-11): CLI `service` dò app + đọc `build` (khoá cũ `ok` giữ nguyên).
  api.route("GET", "/api/health", { tool: "app", access: "read", public: true }, (c) => c.json({ ok: true, app: "bridge-tools", build: deps.buildInfo() }));
  registerIdentityApi(api, deps.identity);
  // 052: luồng đẩy tín hiệu thay đổi (SSE), cùng cổng phiên/quyền như mọi /api/*.
  registerPushApi(api, { hub: deps.pushHub, ...(deps.harness ? { refuse: () => deps.harness!.push.isRefusing() } : {}) });
  // 058: khu Quản trị (tool hệ thống `admin`): link mời.
  registerInviteApi(api, deps.invites);
  // 033: màn Thành viên (tool hệ thống `admin`).
  registerMemberApi(api, deps.members);
  // 067: Cài đặt AI (tool hệ thống `admin`): chỉ dạng che.
  registerAiSettingsApi(api, deps.aiSettings);
  // 073: Key AI cá nhân của người dùng hiện tại (tool nền tảng `app`): chỉ dạng che.
  registerAccountAiKeyApi(api, deps.accountAiKey);
  // 125: đợt "Có gì mới" chưa xem của người gọi + dấu đã xem (tool nền tảng `app`; PUT không phát tín hiệu đẩy).
  registerWhatsNewApi(api, deps.whatsNew);
  // 223: tin admin gửi cho member: phần của người nhận (tool `app`) và phần gửi (tool `admin`).
  registerMessagesApi(api, deps.messages);
  // 220: web báo mở màn hình của tool; lượt thao tác do `createUsageActions` đếm sau route ghi.
  registerUsageApi(api, deps.usage);
  // 224: trang Mức sử dụng (tool `admin`): ai chưa bắt đầu, ai lâu không dùng, và hai mốc.
  registerUsageOverviewApi(api, deps.usage);
  // 221: web báo trang hỏng; lỗi của route do `deps.errors.around` ghi.
  registerErrorApi(api, deps.errors);
  // 225: trang Lỗi và trang lỗi của một người (tool `admin`).
  registerErrorOverviewApi(api, deps.errorOverview);
  // 226: trang Tốc độ (tool `admin`): chỗ nghẽn, máy chủ, và bốn ngưỡng.
  registerSpeedOverviewApi(api, deps.speedOverview);
  // 228: trang Dữ liệu (tool `admin`): loại nào chiếm chỗ, tốc độ tăng, board không ai mở.
  registerDataOverviewApi(api, deps.dataOverview);
  // 227: trang Cần xử lý và số ở menu (tool `admin`).
  registerAttentionApi(api, deps.attention);
  // 059: route công khai xem trước link và tạo tài khoản qua link mời.
  registerInviteSignupApi(api, deps.inviteSignup);
  // 104: GitHub identity của người gọi cho dòng trạng thái chuông (tra lười, D-2).
  // 116: người yêu cầu job dịch (admin → luật key `app`, member → `requester`).
  registerTranslatorApi(api, deps, currentViewer, projectScopeOf("translator"), (c) => deps.identity.getGitHubLogin.identityOf(currentUserId(c)), currentRequester);
  // 088: Worklog Assistant (địa chỉ Jira, Kiểm tra máy chủ Jira).
  registerWorklogAssistantApi(api, deps.worklogAssistant, currentUserId);
  // 145: Todo (bảng sticky riêng của từng người).
  registerTodoApi(api, deps.todo, currentUserId);
  // 173: Slack Catchup (cấu hình của admin); 174: Kết nối Slack của chính người gọi; 175: channel và lựa chọn của chính người gọi; 176: memo của chính người gọi.
  registerSlackCatchupApi(api, deps.slackCatchup, currentUserId);
  registerSlackConnectionApi(api, deps.slackCatchup, currentUserId);
  registerCatchupChannelsApi(api, deps.slackCatchup, currentUserId);
  registerCatchupMemosApi(api, deps.slackCatchup, currentUserId);
  // `/api/*` không khớp route nào: JSON 404, không rơi xuống index.html.
  // Cũng qua cổng: chưa đăng nhập thì 401 chứ không lộ route nào có hay không.
  app.all("/api/*", async (c) => sessionGate(c, { method: c.req.method, public: false }) ?? c.json({ error: "not_found" }, 404));

  if (deps.harness) app.route("/__test__", testHarnessRoutes(deps.harness));
  const webRoot = options.webRoot ?? DEFAULT_WEB_ROOT;
  // 129 (D-8): response trả `index.html` (đường `/`, `/index.html`, đường dự phòng SPA) không được trình duyệt cache theo heuristic
  // (không có Last-Modified/ETag), để tab tải lại sau deploy lấy JS mới.
  const htmlNoCache: MiddlewareHandler = async (c, next) => {
    await next();
    if (c.res.headers.get("content-type")?.startsWith("text/html")) c.header("Cache-Control", "no-cache");
  };
  app.use("/*", htmlNoCache);
  // 199 (D-8, AC-8): chỉ `/assets/*` được nén (`/api/*` có luồng SSE, ADR-0037) và cache lâu dài (tên file mang mã băm).
  const assetCache: MiddlewareHandler = async (c, next) => {
    await next();
    if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable");
  };
  app.use("/assets/*", compress({ encoding: "gzip" }), assetCache);
  app.use("/*", serveStatic({ root: webRoot }));
  // File đã mất (bản cũ sau deploy) phải là 404, không rơi xuống index.html: trình duyệt sẽ báo sai kiểu nội dung.
  app.all("/assets/*", (c) => c.text("not found", 404, { "Cache-Control": "no-store" }));
  app.get("*", serveStatic({ path: `${webRoot}/index.html` }));
  return { app, apiTable: api.table };
}
