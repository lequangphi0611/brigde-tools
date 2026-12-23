import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { SetUserAccess } from "../../contexts/identity-access/application/set-user-access.ts";
import { SqliteUserAccessRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../../contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import { SqliteUserAccountRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { SqliteTrackingRepository } from "../../tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { contentHash } from "../../tools/translator/contexts/tracking/domain/content.ts";
import { SqliteTranslationJobRepository } from "../../tools/translator/contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { SqliteUnitOfWork } from "../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ApiRouteEntry } from "../api-route.ts";
import { createAppWithApiTable } from "../app.ts";
import { GRANTABLE_TOOLS } from "../tool-catalog.ts";

const PASSWORD = "mat-khau-admin-1";
const LOOPBACK = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const LAN = { incoming: { socket: { remoteAddress: "192.168.1.20" } } };
const JSON_HEADERS = { "content-type": "application/json" };

let deps: Deps;
let app: ReturnType<typeof createAppWithApiTable>["app"];
let table: readonly ApiRouteEntry[];
let setAccess: SetUserAccess;
let cookies: { A: string; MT: string; MN: string };
let ids: { MT: number; MN: number };

const concrete = (path: string) => path.replace(/:\w+/g, "x");
const req = (e: { method: string; path: string }, cookie?: string, opts: { json?: boolean; env?: object } = {}) =>
  app.request(
    concrete(e.path),
    { method: e.method, headers: { ...(e.method !== "GET" && opts.json !== false ? JSON_HEADERS : {}), ...(cookie ? { cookie } : {}) }, ...(e.method === "GET" ? {} : { body: "{}" }) },
    opts.env ?? LOOPBACK,
  );
const cookie = (t: string) => `${deps.identity.cookieName}=${t}`;

async function member(username: string): Promise<{ id: number; cookie: string }> {
  const h = deps.harness!.identity.routes;
  const created = await h.request("/accounts", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username, password: PASSWORD, role: "member" }) });
  const { id } = (await created.json()) as { id: number };
  const session = (await (await h.request("/sessions", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username }) })).json()) as { token: string };
  return { id, cookie: cookie(session.token) };
}

beforeEach(async () => {
  deps = buildDeps("fake");
  deps.storage.raw.exec("DELETE FROM user_project_grant; DELETE FROM user_tool_grant; DELETE FROM user_session; DELETE FROM user_account");
  ({ app, apiTable: table } = createAppWithApiTable(deps));
  const r = await deps.identity.setUp.setUp("octo-cat", PASSWORD);
  const mt = await member("thanh-vien-a");
  const mn = await member("thanh-vien-b");
  setAccess = new SetUserAccess({
    accounts: new SqliteUserAccountRepository(deps.storage),
    access: new SqliteUserAccessRepository(deps.storage),
    unitOfWork: new SqliteUnitOfWork(deps.storage),
    clock: deps.harness!.clock,
    catalog: GRANTABLE_TOOLS,
  });
  setAccess.set(mt.id, [{ tool: "translator", projects: ["org:fake/1"] }]);
  ids = { MT: mt.id, MN: mn.id };
  cookies = { A: cookie(r.ok ? r.sessionToken : ""), MT: mt.cookie, MN: mn.cookie };
});

const translatorRoutes = () => table.filter((r) => r.tool === "translator");

describe("030 AC-9 cổng phân quyền", () => {
  it("member không tool: mọi route translator → 403 forbidden", async () => {
    expect(translatorRoutes().length).toBeGreaterThan(20);
    for (const r of translatorRoutes()) {
      const res = await req(r, cookies.MN);
      expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 403]);
      expect(await res.json()).toEqual({ error: "forbidden" });
    }
  });

  it("member không tool: route nền tảng (read, self) đi qua phân quyền", async () => {
    expect((await app.request("/api/session", { headers: { cookie: cookies.MN } }, LOOPBACK)).status).toBe(200);
    const wrong = await app.request("/api/account/password", { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookies.MN }, body: JSON.stringify({ currentPassword: "sai-mat-khau-1", newPassword: "mat-khau-moi-12" }) }, LOOPBACK);
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: "wrong_current_password" });
    expect((await app.request("/api/session", { method: "DELETE", headers: { ...JSON_HEADERS, cookie: cookies.MN }, body: "{}" }, LOOPBACK)).status).toBe(204);
  });

  it("member có translator: read qua, write 403, viewing-project (self) không bị 403", async () => {
    for (const r of translatorRoutes()) {
      const res = await req(r, cookies.MT);
      if (r.access === "write") {
        expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 403]);
        expect(await res.json()).toEqual({ error: "forbidden" });
      } else if (r.adminOnly) {
        expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 403]); // 061
      } else {
        expect([401, 403]).not.toContain(res.status);
      }
    }
  });

  it("admin: không route nào 403", async () => {
    for (const r of table.filter((x) => !x.public)) {
      if (r.method === "DELETE" && r.path === "/api/session") continue;
      expect((await req(r, cookies.A)).status, `${r.method} ${r.path}`).not.toBe(403);
    }
  });

  it("không cookie → 401 (trước phân quyền)", async () => {
    const res = await req({ method: "POST", path: "/api/queue/pause" }, undefined, { env: LAN });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  it("thứ tự 403 trước 415: member không tool thiếu JSON → 403; member có tool gọi route self thiếu JSON → 415", async () => {
    expect((await req({ method: "POST", path: "/api/queue/pause" }, cookies.MN, { json: false })).status).toBe(403);
    expect((await req({ method: "PUT", path: "/api/viewing-project" }, cookies.MN, { json: false })).status).toBe(403);
    const res = await req({ method: "PUT", path: "/api/viewing-project" }, cookies.MT, { json: false });
    expect(res.status).toBe(415);
  });

  it("ngoại lệ probe loopback giữ nguyên (không cookie)", async () => {
    for (const p of ["/api/status/summary", "/api/status"]) expect((await app.request(p, {}, LOOPBACK)).status, p).toBe(200);
  });

  it("thu hồi có hiệu lực ở request kế tiếp, không cần đăng nhập lại", async () => {
    expect((await app.request("/api/issues", { headers: { cookie: cookies.MT } }, LOOPBACK)).status).toBe(200);
    setAccess.set(ids.MT, []);
    const res = await app.request("/api/issues", { headers: { cookie: cookies.MT } }, LOOPBACK);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  it("/api/khong-co với cookie member không tool → 404 not_found", async () => {
    const res = await app.request("/api/khong-co", { headers: { cookie: cookies.MN } }, LOOPBACK);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  it("route chỉ admin (adminOnly) → member có tool bị 403, admin qua", async () => {
    const { Hono } = await import("hono");
    const { createApiRouter } = await import("../api-route.ts");
    const { createAccessGate } = await import("./access-gate.ts");
    const local = new Hono();
    const api = createApiRouter(local, { guard: createAccessGate(deps.identity) });
    api.route("GET", "/api/only-admin", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json({ ok: true }));
    expect((await local.request("/api/only-admin", { headers: { cookie: cookies.MT } }, LOOPBACK)).status).toBe(403);
    expect((await local.request("/api/only-admin", { headers: { cookie: cookies.A } }, LOOPBACK)).status).toBe(200);
  });
});

describe("061 vận hành translator chỉ admin", () => {
  const OPS = ["/api/queue", "/api/status", "/api/status/summary"];
  const PROBE = ["/api/status", "/api/status/summary"];
  const get = (p: string, c?: string, env: object = LOOPBACK) => app.request(p, { headers: c ? { cookie: c } : {} }, env);

  it("AC-1 member có translator: 403 forbidden, loopback và LAN, handler không chạy", async () => {
    const q = deps.queries.queue;
    const calls: string[] = [];
    const orig = { q: q.get, s: deps.queries.status.get, m: deps.queries.status.summary };
    q.get = () => (calls.push("queue"), orig.q.call(q));
    deps.queries.status.get = () => (calls.push("status"), orig.s.call(deps.queries.status));
    deps.queries.status.summary = () => (calls.push("summary"), orig.m.call(deps.queries.status));
    try {
      for (const env of [LOOPBACK, LAN]) {
        for (const p of OPS) {
          const res = await get(p, cookies.MT, env);
          expect([p, res.status]).toEqual([p, 403]);
          expect(await res.json()).toEqual({ error: "forbidden" });
        }
      }
      expect(calls).toEqual([]);
    } finally {
      q.get = orig.q;
      deps.queries.status.get = orig.s;
      deps.queries.status.summary = orig.m;
    }
  });

  it("AC-2 admin 200", async () => {
    for (const p of OPS) expect((await get(p, cookies.A)).status, p).toBe(200);
  });

  it("AC-3 probe loopback không phiên (hoặc cookie sai) → 200; /api/queue → 401", async () => {
    for (const c of [undefined, `${deps.identity.cookieName}=sai-token`]) {
      for (const p of PROBE) expect((await get(p, c)).status, p).toBe(200);
      const q = await get("/api/queue", c);
      expect(q.status).toBe(401);
      expect(await q.json()).toEqual({ error: "unauthenticated" });
    }
    expect(await (await get("/api/status/summary")).json()).toHaveProperty("problems");
    expect(await (await get("/api/status")).json()).toHaveProperty("build");
  });

  it("AC-4 loopback có phiên member → 403; đang buộc đổi mật khẩu → password_change_required", async () => {
    for (const p of PROBE) {
      const res = await get(p, cookies.MT);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    }
    new SqliteUserAccountRepository(deps.storage).resetPassword(ids.MT, "scrypt$x", "2026-12-01T00:00:00.000Z");
    for (const p of PROBE) {
      const res = await get(p, cookies.MT);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "password_change_required" });
    }
  });

  it("AC-5 không loopback, không phiên → 401", async () => {
    for (const p of OPS) {
      const res = await get(p, undefined, LAN);
      expect(res.status, p).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthenticated" });
    }
  });
});

describe("030 AC-10 GET /api/session trả access", () => {
  const session = async (c?: string) => (await app.request("/api/session", { headers: c ? { cookie: c } : {} }, LOOPBACK)).json();

  it("admin / member có translator / member không tool", async () => {
    expect(await session(cookies.A)).toEqual({ state: "authenticated", user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }, { tool: "todo" }] } });
    expect(await session(cookies.MT)).toMatchObject({ user: { role: "member" }, access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } });
    expect(await session(cookies.MN)).toMatchObject({ access: { tools: [] } });
  });

  it("anonymous không đổi", async () => {
    expect(await session()).toEqual({ state: "anonymous" });
  });

  it("POST /api/session trả user + access của member", async () => {
    const res = await app.request("/api/session", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username: "thanh-vien-a", password: PASSWORD }) }, LOOPBACK);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { username: "thanh-vien-a", role: "member", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } });
  });
});

describe("030 AC-11 PUT /api/viewing-project theo phạm vi", () => {
  const put = (cookieValue: string, project: number) =>
    app.request("/api/viewing-project", { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookieValue }, body: JSON.stringify({ project }) }, LOOPBACK);
  const seq = async (cookieValue: string) => ((await (await app.request("/api/viewing-project", { headers: { cookie: cookieValue } }, LOOPBACK)).json()) as { project: { seq: number } }).project.seq;

  beforeEach(() => {
    deps.harness!.projects.sync([
      { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] },
      { owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [] },
    ]);
  });

  it("member: trong phạm vi 200, ngoài phạm vi 404 project_not_found và giữ lựa chọn; admin: project 2 → 200", async () => {
    expect((await put(cookies.MT, 1)).status).toBe(200);
    const out = await put(cookies.MT, 2);
    expect(out.status).toBe(404);
    expect(await out.json()).toEqual({ error: "project_not_found" });
    expect(await seq(cookies.MT)).toBe(1);
    expect((await put(cookies.A, 2)).status).toBe(200);
  });
});

describe("060 AC-6 cổng phiên chặn người phải đổi mật khẩu", () => {
  const send = (method: string, path: string, cookieValue?: string, env: object = LOOPBACK) =>
    app.request(path, { method, headers: { ...(method !== "GET" ? JSON_HEADERS : {}), ...(cookieValue ? { cookie: cookieValue } : {}) }, ...(method !== "GET" ? { body: "{}" } : {}) }, env);

  it("403 password_change_required cho mọi route trừ session/đổi mật khẩu/đăng xuất; 401 đứng trước; probe loopback không cookie vẫn qua", async () => {
    const repo = new SqliteUserAccountRepository(deps.storage);
    repo.resetPassword(repo.findByUsernameKey("octo-cat")!.id, "scrypt$x", "2026-12-01T00:00:00.000Z");
    for (const [m, p] of [["GET", "/api/unread"], ["GET", "/api/admin/invites"], ["PUT", "/api/viewing-project"], ["POST", "/api/queue/pause"]] as const) {
      const res = await send(m, p, cookies.A);
      expect([m, p, res.status]).toEqual([m, p, 403]);
      expect(await res.json()).toEqual({ error: "password_change_required" });
    }
    const session = await send("GET", "/api/session", cookies.A);
    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({ state: "authenticated", user: { mustChangePassword: true } });

    const change = await send("PUT", "/api/account/password", cookies.A);
    expect([400, 429]).toContain(change.status); // qua cổng; thân rỗng nên handler từ chối
    expect(await change.json()).not.toEqual({ error: "password_change_required" });
    expect((await send("DELETE", "/api/session", cookies.A)).status).toBe(204);

    expect((await send("GET", "/api/unread")).status).toBe(401);
    expect((await send("GET", "/api/status")).status).toBe(200);
  });

  it("tài khoản không có cờ không bị chặn", async () => {
    expect((await send("GET", "/api/unread", cookies.A)).status).toBe(200);
  });

  it("allowlist so theo đường khai báo, không theo đường request: PUT /api/account/password trả user.mustChangePassword = false", async () => {
    const repo = new SqliteUserAccountRepository(deps.storage);
    repo.resetPassword(repo.findByUsernameKey("octo-cat")!.id, await new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS).hash("tam-thoi-1234-abcd"), "2026-12-01T00:00:00.000Z");
    const res = await app.request("/api/account/password", { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookies.A }, body: JSON.stringify({ currentPassword: "tam-thoi-1234-abcd", newPassword: "mat-khau-moi-9999" }) }, LOOPBACK);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, user: { username: "octo-cat", role: "admin", mustChangePassword: false } });
  });
});

describe("031 AC-7 member đọc theo phạm vi", () => {
  const get = (p: string, c?: string, env: object = LOOPBACK) => app.request(p, { headers: c ? { cookie: c } : {} }, env);

  it("member: /api/onboarding → 403, handler không chạy; /api/unread → 200 chuông của chính member (103)", async () => {
    const calls: string[] = [];
    const o = deps.queries.onboarding;
    const orig = o.get;
    o.get = () => (calls.push("onboarding"), orig.call(o));
    try {
      const res = await get("/api/onboarding", cookies.MT);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
      expect(calls).toEqual([]);
      const unread = await get("/api/unread", cookies.MT);
      expect(unread.status).toBe(200);
      expect(await unread.json()).toMatchObject({ count: 0, items: [] });
      expect((await get("/api/unread", cookies.MN)).status).toBe(403); // không có translator
      for (const p of ["/api/unread", "/api/onboarding"]) expect((await get(p, cookies.A)).status, p).toBe(200);
    } finally {
      o.get = orig;
    }
  });

  it("không cookie → 401 kể cả loopback", async () => {
    for (const p of ["/api/unread", "/api/onboarding"]) expect((await get(p)).status, p).toBe(401);
  });

  it("member được cấp board không có trong app: không thấy project nào; issue không tồn tại và issue ngoài phạm vi cùng 404", async () => {
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/9"] }]);
    const list = (await (await get("/api/issues", cookies.MT)).json()) as { projects: unknown[]; project: unknown; issues: unknown[] };
    expect(list).toMatchObject({ projects: [], project: null, issues: [] });
    expect(await (await get("/api/viewing-project", cookies.MT)).json()).toEqual({ project: null, projects: [] });
    expect(await (await get("/api/backlog?project=1", cookies.MT)).json()).toMatchObject({ project: null, rows: [] });
    const missing = await get("/api/issues/I_KHONG_CO", cookies.MT);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "issue_not_found" });
  });

  it("member B2: issue ngoài phạm vi 404 giống hệt issue không tồn tại; issue trong phạm vi 200, read của chính member (103); admin thấy cả hai", async () => {
    // 103: bản dịch sau mốc đọc của admin (mốc = lúc SetUpFirstAdmin) và của member (lúc tạo) nên chưa đọc với cả hai.
    const T = new Date(deps.harness!.clock.now().getTime() + 60_000).toISOString();
    const tracking = new SqliteTrackingRepository(deps.storage);
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    for (const [id, board] of [["I_A", "org:fake/1"], ["I_Y", "org:fake/2"]] as const) {
      tracking.saveIssue({ id, projectId: board, ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: `https://h/${id}`, assignees: [] });
      tracking.saveProjectIssue({ projectId: board, issueId: id, closed: false, onBoard: true });
      tracking.setLastTranslatedAt(id, T);
    }
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/2"] }]);

    const outside = await get("/api/issues/I_A", cookies.MT);
    const missing = await get("/api/issues/I_KHONG_CO", cookies.MT);
    expect([outside.status, missing.status]).toEqual([404, 404]);
    expect(await outside.json()).toEqual(await missing.json());

    const inside = await get("/api/issues/I_Y", cookies.MT);
    expect(inside.status).toBe(200);
    expect(((await inside.json()) as { read: { unread: boolean } }).read.unread).toBe(true);

    const list = (await (await get("/api/issues", cookies.MT)).json()) as { projects: Array<{ seq: number }>; issues: Array<{ id: string }> };
    expect(list.projects.map((p) => p.seq)).toEqual([2]);
    expect(list.issues.map((i) => i.id)).toEqual(["I_Y"]);

    expect((await get("/api/issues/I_A", cookies.A)).status).toBe(200);
    expect(((await (await get("/api/unread", cookies.A)).json()) as { count: number }).count).toBe(2);
  });
});

describe("103 AC-7 HTTP: mỗi người chỉ đọc và ghi read state của mình", () => {
  const get = (p: string, c: string) => app.request(p, { headers: { cookie: c } }, LOOPBACK);
  const send = (method: string, p: string, c: string | undefined, body: unknown, headers: Record<string, string> = JSON_HEADERS) =>
    app.request(p, { method, headers: { ...headers, ...(c ? { cookie: c } : {}) }, body: JSON.stringify(body) }, LOOPBACK);
  const count = async (c: string) => ((await (await get("/api/unread", c)).json()) as { count: number; items: Array<{ id: string }> }).count;
  let T: string;
  let admin2: string;

  beforeEach(async () => {
    // Member B2 (chỉ org:fake/2) và admin thứ hai tạo trước bản dịch (mốc trước); octo-cat là admin có mốc lúc thiết lập.
    const h = deps.harness!.identity.routes;
    await h.request("/accounts", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username: "quan-tri-2", password: PASSWORD, role: "admin" }) });
    admin2 = cookie(((await (await h.request("/sessions", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ username: "quan-tri-2" }) })).json()) as { token: string }).token);
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/2"] }]);
    T = new Date(deps.harness!.clock.now().getTime() + 60_000).toISOString();
    const tracking = new SqliteTrackingRepository(deps.storage);
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    for (const [id, board] of [["I_A", "org:fake/1"], ["I_Y", "org:fake/2"]] as const) {
      tracking.saveIssue({ id, projectId: board, ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: `https://h/${id}`, assignees: [] });
      tracking.saveProjectIssue({ projectId: board, issueId: id, closed: false, onBoard: true });
      tracking.setLastTranslatedAt(id, T);
    }
    // Issue chỉ có mốc trong phạm vi của B2.
    tracking.saveIssue({ id: "I_M", projectId: "org:fake/2", ghUpdatedAt: T, closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
    tracking.saveProjectIssue({ projectId: "org:fake/2", issueId: "I_M", closed: false, onBoard: true });
  });

  it("member đọc chuông và đánh dấu của mình bằng PUT; admin không đổi", async () => {
    const view = (await (await get("/api/unread", cookies.MT)).json()) as { count: number; items: Array<{ id: string; projectTitle: string | null }> };
    expect(view.count).toBe(1);
    expect(view.items.map((i) => i.id)).toEqual(["I_Y"]);
    const res = await send("PUT", "/api/issues/I_Y/read", cookies.MT, { upTo: T });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unread: false });
    expect(await count(cookies.MT)).toBe(0);
    expect(await count(cookies.A)).toBe(2);
    expect(await count(admin2)).toBe(2);
    deps.harness!.clock.set(new Date(Date.parse(T) + 60_000).toISOString()); // asOf sau bản dịch
    expect(await (await send("PUT", "/api/issues/I_Y/unread", cookies.MT, {})).json()).toEqual({ unread: true });
    expect(await count(cookies.MT)).toBe(1);
    const { asOf } = (await (await get("/api/unread", cookies.MT)).json()) as { asOf: string };
    expect(await (await send("PUT", "/api/unread/mark-all-read", cookies.MT, { upTo: asOf })).json()).toEqual({ marked: 1 });
    expect(await count(cookies.MT)).toBe(0);
    expect(await count(cookies.A)).toBe(2);
  });

  it("ngoài phạm vi và không tồn tại cùng 404; chỉ có mốc 409; POST của member 403", async () => {
    const outside = await send("PUT", "/api/issues/I_A/read", cookies.MT, { upTo: T });
    const missing = await send("PUT", "/api/issues/I_KHONG_CO/read", cookies.MT, { upTo: T });
    expect([outside.status, missing.status]).toEqual([404, 404]);
    expect(await outside.json()).toEqual({ error: "issue_not_found" });
    expect(await missing.json()).toEqual({ error: "issue_not_found" });
    const unreadMissing = await send("PUT", "/api/issues/I_KHONG_CO/unread", cookies.MT, {});
    expect([unreadMissing.status, await unreadMissing.json()]).toEqual([404, { error: "issue_not_found" }]);
    const loaded = await send("PUT", "/api/issues/I_M/read", cookies.MT, { upTo: T });
    expect([loaded.status, await loaded.json()]).toEqual([409, { error: "issue_not_loaded" }]);
    for (const [p, body] of [["/api/issues/I_Y/read", { upTo: T }], ["/api/issues/I_Y/unread", {}], ["/api/unread/mark-all-read", { upTo: T }]] as const) {
      const post = await send("POST", p, cookies.MT, body);
      expect([p, post.status, await post.json()]).toEqual([p, 403, { error: "forbidden" }]);
    }
    expect(await count(cookies.MT)).toBe(1);
  });

  it("POST của admin ghi dấu của chính admin gọi", async () => {
    const res = await send("POST", "/api/issues/I_A/read", cookies.A, { upTo: T });
    expect([res.status, await res.json()]).toEqual([200, { unread: false }]);
    expect(await count(cookies.A)).toBe(1);
    expect(await count(admin2)).toBe(2);
    expect(await count(cookies.MT)).toBe(1);
  });

  it("cổng: thiếu JSON 415, thân {} 400, không cookie 401", async () => {
    expect((await send("PUT", "/api/issues/I_Y/read", cookies.MT, { upTo: T }, {})).status).toBe(415);
    const bad = await send("PUT", "/api/issues/I_Y/read", cookies.MT, {});
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
    expect((await send("PUT", "/api/unread/mark-all-read", cookies.MT, { upTo: "x" })).status).toBe(400);
    const anon = await app.request("/api/issues/I_Y/read", { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ upTo: T }) }, LAN);
    expect(anon.status).toBe(401);
    expect(await count(cookies.MT)).toBe(1);
  });
});

describe("116 AC-5 HTTP: POST /api/issues/:id/translate-now mức scoped, chỉ trong board được xem", () => {
  const send = (p: string, c: string | undefined, opts: { json?: boolean; env?: object } = {}) =>
    app.request(p, { method: "POST", headers: { ...(opts.json !== false ? JSON_HEADERS : {}), ...(c ? { cookie: c } : {}) }, body: "{}" }, opts.env ?? LOOPBACK);
  const jobsOf = (issueId: string) =>
    deps.storage.raw.prepare("SELECT requester_user_id AS userId, requester_key_rule AS keyRule FROM job WHERE issue_id = ?").all(issueId) as Array<{ userId: number; keyRule: string }>;

  beforeEach(() => {
    // Member có translator chỉ được cấp org:fake/2; I_A chỉ trên P1, I_Y chỉ trên P2, I_B trên cả hai; mỗi issue có title chưa dịch.
    const T = new Date(deps.harness!.clock.now().getTime() + 60_000).toISOString();
    const tracking = new SqliteTrackingRepository(deps.storage);
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    for (const [id, boards] of [["I_A", ["org:fake/1"]], ["I_Y", ["org:fake/2"]], ["I_B", ["org:fake/1", "org:fake/2"]]] as const) {
      tracking.saveIssue({ id, projectId: boards[0], ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: `https://h/${id}`, assignees: [] });
      for (const board of boards) tracking.saveProjectIssue({ projectId: board, issueId: id, closed: false, onBoard: true });
      tracking.upsertContents(id, [{ id: `title:${id}`, kind: "title", ghId: null, author: null, text: `題名${id}`, hash: contentHash(`題名${id}`), ghCreatedAt: null, ghUpdatedAt: T, mentions: [] }]);
    }
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/2"] }]);
  });

  it("member: ngoài phạm vi và không tồn tại cùng 404 issue_not_found, không job; trong phạm vi (cả issue trên hai board) 200, job mang người yêu cầu luật requester", async () => {
    const outside = await send("/api/issues/I_A/translate-now", cookies.MT);
    const missing = await send("/api/issues/khong-co/translate-now", cookies.MT);
    expect([outside.status, await outside.json()]).toEqual([404, { error: "issue_not_found" }]);
    expect([missing.status, await missing.json()]).toEqual([404, { error: "issue_not_found" }]);
    expect(jobsOf("I_A")).toEqual([]);

    for (const id of ["I_Y", "I_B"]) {
      const res = await send(`/api/issues/${id}/translate-now`, cookies.MT);
      expect([id, res.status, await res.json()]).toEqual([id, 200, { queued: 1 }]);
      expect(jobsOf(id)).toEqual([{ userId: ids.MT, keyRule: "requester" }]);
    }
  });

  it("admin: phạm vi all, job mang người yêu cầu luật app", async () => {
    const res = await send("/api/issues/I_A/translate-now", cookies.A);
    expect([res.status, await res.json()]).toEqual([200, { queued: 1 }]);
    expect(jobsOf("I_A")).toEqual([{ userId: expect.any(Number), keyRule: "app" }]);
  });

  it("member không tool 403 forbidden; không phiên 401; thiếu Content-Type JSON 415; handler không chạy", async () => {
    const noTool = await send("/api/issues/I_Y/translate-now", cookies.MN);
    expect([noTool.status, await noTool.json()]).toEqual([403, { error: "forbidden" }]);
    const anon = await send("/api/issues/I_Y/translate-now", undefined, { env: LAN });
    expect([anon.status, await anon.json()]).toEqual([401, { error: "unauthenticated" }]);
    const form = await send("/api/issues/I_Y/translate-now", cookies.MT, { json: false });
    expect([form.status, await form.json()]).toEqual([415, { error: "unsupported_media_type" }]);
    expect(jobsOf("I_Y")).toEqual([]);
  });

  it("radio API, luật key chung không cho key (tắt member-translate, member chưa có key riêng) → 409 ai_unavailable + reason, không job, không bí mật; admin (luật app) vẫn xếp được", async () => {
    expect(deps.aiSettings.saveBaseUrl.save("https://litellm.corp-test.local", 1)).toEqual({ ok: true });
    expect(deps.aiSettings.saveAppKey.save({ token: "sk-app-0123456789abcdefAPPK", model: "app-m" }, 1)).toEqual({ ok: true });
    expect(deps.aiSettings.selectProvider.select("anthropic-api", 1)).toMatchObject({ ok: true });
    expect(deps.aiSettings.setSharedKeyScope.set("member-translate", false, 1)).toMatchObject({ ok: true });
    const blocked = await send("/api/issues/I_Y/translate-now", cookies.MT);
    const body = await blocked.text();
    expect([blocked.status, JSON.parse(body)]).toEqual([409, { error: "ai_unavailable", reason: "shared_key_off" }]);
    for (const secret of ["sk-app", "0123456789abcdef", "litellm.corp-test.local", "app-m"]) expect(body).not.toContain(secret);
    expect(jobsOf("I_Y")).toEqual([]);
    const admin = await send("/api/issues/I_Y/translate-now", cookies.A);
    expect([admin.status, await admin.json()]).toEqual([200, { queued: 1 }]);
  });

  it("D-7 GET /api/issues/:id: requesterKeyProblem chỉ cho người yêu cầu của job failed lỗi key; admin xem → null", async () => {
    expect((await send("/api/issues/I_Y/translate-now", cookies.MT)).status).toBe(200);
    const jobs = new SqliteTranslationJobRepository(deps.storage);
    const job = jobs.claimNext(deps.harness!.clock.now().toISOString())!;
    jobs.fail(job.id, "key_rejected", deps.harness!.clock.now().toISOString(), 0);
    const view = async (c: string) => ((await (await app.request("/api/issues/I_Y", { headers: { cookie: c } }, LOOPBACK)).json()) as { translateNow: unknown }).translateNow;
    expect(await view(cookies.MT)).toEqual({ count: 1, requesterKeyProblem: { reason: "key_rejected" } });
    expect(await view(cookies.A)).toEqual({ count: 1, requesterKeyProblem: null });
  });
});

describe("117 AC-5, AC-11 HTTP: open-by-url và :id/load mức scoped, chỉ trong board được xem", () => {
  const send = (p: string, c: string | undefined, body: unknown = {}, opts: { json?: boolean; env?: object } = {}) =>
    app.request(p, { method: "POST", headers: { ...(opts.json !== false ? JSON_HEADERS : {}), ...(c ? { cookie: c } : {}) }, body: JSON.stringify(body) }, opts.env ?? LOOPBACK);
  const open = (n: number, c: string | undefined, opts: { json?: boolean; env?: object } = {}) => send("/api/issues/open-by-url", c, { url: `https://ghes.example/acme/web/issues/${n}` }, opts);
  const load = (id: string, c: string | undefined, opts: { json?: boolean; env?: object } = {}) => send(`/api/issues/${id}/load`, c, {}, opts);
  const loaded = (id: string) => new SqliteTrackingRepository(deps.storage).getIssue(id)?.contentsLoaded;
  const snap = (nodeId: string, number: number) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `題名${nodeId}`, body: "本文", assignees: [], updatedAt: "2026-11-20T10:00:00Z", comments: [],
  });

  beforeEach(() => {
    // Chỉ có mốc: I_W (#22) chỉ trên P1, I_Z (#21) chỉ trên P2, I_B (#31) trên cả hai; #30 có trên GitHub nhưng không trên board nào.
    const T = "2026-11-20T09:00:00.000Z";
    const tracking = new SqliteTrackingRepository(deps.storage);
    tracking.ensureProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1 });
    tracking.ensureProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2 });
    for (const [id, boards] of [["I_W", ["org:fake/1"]], ["I_Z", ["org:fake/2"]], ["I_B", ["org:fake/1", "org:fake/2"]]] as const) {
      tracking.saveIssue({ id, projectId: boards[0], ghUpdatedAt: T, closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
      for (const board of boards) tracking.saveProjectIssue({ projectId: board, issueId: id, closed: false, onBoard: true });
    }
    const github = deps.harness!.github;
    github.seedBoard({ owner: "fake", ownerType: "org", number: 1 }, { title: "P1", issues: [snap("I_W", 22), snap("I_B", 31), { ...snap("I_X", 30), onBoard: false }] });
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "P2", issues: [snap("I_Z", 21), snap("I_B", 31)] });
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/2"] }]);
  });

  it("member load: ngoài phạm vi 404 giống hệt id không có, không ghi; trong phạm vi (cả issue trên hai board) 200", async () => {
    const outside = await load("I_W", cookies.MT);
    const missing = await load("khong-co", cookies.MT);
    expect([outside.status, missing.status]).toEqual([404, 404]);
    expect(await outside.text()).toBe(await missing.text());
    expect(loaded("I_W")).toBe(false);
    for (const id of ["I_Z", "I_B"]) {
      const res = await load(id, cookies.MT);
      expect([id, res.status, await res.json()]).toEqual([id, 200, { issueId: id }]);
      expect(loaded(id)).toBe(true);
    }
  });

  it("member open-by-url: ngoài phạm vi, không trên board, GitHub không có → cùng 409 thân giống hệt, không ghi; trong phạm vi 200", async () => {
    const bodies: string[] = [];
    for (const n of [22, 30, 999]) {
      const res = await open(n, cookies.MT);
      expect([n, res.status]).toEqual([n, 409]);
      bodies.push(await res.text());
    }
    expect(new Set(bodies)).toEqual(new Set([JSON.stringify({ error: "issue_not_on_board" })]));
    expect(loaded("I_W")).toBe(false);
    const ok = await open(21, cookies.MT);
    expect([ok.status, await ok.json()]).toEqual([200, { issueId: "I_Z" }]);
  });

  it("admin không đổi: #999 → 404 issue_not_found, #30 → 409, issue P1 mở và tải được", async () => {
    const missing = await open(999, cookies.A);
    expect([missing.status, await missing.json()]).toEqual([404, { error: "issue_not_found" }]);
    const off = await open(30, cookies.A);
    expect([off.status, await off.json()]).toEqual([409, { error: "issue_not_on_board" }]);
    const res = await load("I_W", cookies.A);
    expect([res.status, await res.json()]).toEqual([200, { issueId: "I_W" }]);
  });

  it("member không tool 403 forbidden; không phiên 401; thiếu Content-Type JSON 415; handler không chạy", async () => {
    for (const res of [await load("I_Z", cookies.MN), await open(21, cookies.MN)]) expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    for (const res of [await load("I_Z", undefined, { env: LAN }), await open(21, undefined, { env: LAN })]) expect([res.status, await res.json()]).toEqual([401, { error: "unauthenticated" }]);
    for (const res of [await load("I_Z", cookies.MT, { json: false }), await open(21, cookies.MT, { json: false })]) expect([res.status, await res.json()]).toEqual([415, { error: "unsupported_media_type" }]);
    expect(loaded("I_Z")).toBe(false);
  });
});

describe("118 AC-12 HTTP: kiểm/thêm project mức scoped, danh sách owner cho phép", () => {
  const send = (method: string, p: string, c: string | undefined, body: unknown = {}, opts: { json?: boolean; env?: object } = {}) =>
    app.request(p, { method, headers: { ...(opts.json !== false ? JSON_HEADERS : {}), ...(c ? { cookie: c } : {}) }, body: JSON.stringify(body) }, opts.env ?? LOOPBACK);
  const get = (p: string, c: string) => app.request(p, { headers: { cookie: c } }, LOOPBACK);
  const url = (owner: string, n: number) => `https://ghes.example/orgs/${owner}/projects/${n}`;
  const inspect = (u: string, c: string | undefined, opts: { json?: boolean; env?: object } = {}) => send("POST", "/api/projects/inspect", c, { url: u }, opts);
  const add = (u: string, c: string | undefined, opts: { json?: boolean; env?: object } = {}) => send("POST", "/api/projects", c, { url: u, statusField: null, closedStatuses: [] }, opts);
  const setOwners = (owners: unknown, c = cookies.A) => send("PUT", "/api/projects/member-owners", c, { owners });
  const tracked = () => new SqliteTrackingRepository(deps.storage).listProjects().map((p) => p.id);
  const grantsOf = (id: number) => new SqliteUserAccessRepository(deps.storage).grantsOf(id);

  beforeEach(() => {
    const github = deps.harness!.github;
    github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [] });
    github.seedBoard({ owner: "fake", ownerType: "org", number: 3 }, { title: "Bảng thứ ba", issues: [] });
    github.seedBoard({ owner: "other", ownerType: "org", number: 3 }, { title: "Khác", issues: [] });
  });

  it("danh sách rỗng: member nhận 409 owner_not_allowed ở inspect và add, không thêm project", async () => {
    for (const res of [await inspect(url("fake", 2), cookies.MT), await add(url("fake", 2), cookies.MT)]) {
      expect([res.status, await res.text()]).toEqual([409, JSON.stringify({ error: "owner_not_allowed" })]);
    }
    expect(tracked()).toEqual(["org:fake/1"]);
  });

  it("admin đặt danh sách; member đọc được, không đặt được; member không tool 403", async () => {
    const put = await setOwners(["Fake", "acme", "fake "]);
    expect([put.status, await put.json()]).toEqual([200, { owners: ["Fake", "acme"] }]);
    const read = await get("/api/projects/member-owners", cookies.MT);
    expect([read.status, await read.json()]).toEqual([200, { owners: ["Fake", "acme"] }]);
    const forbidden = await setOwners([], cookies.MT);
    expect([forbidden.status, await forbidden.json()]).toEqual([403, { error: "forbidden" }]);
    expect((await get("/api/projects/member-owners", cookies.MN)).status).toBe(403);
    expect(await (await get("/api/projects/member-owners", cookies.A)).json()).toEqual({ owners: ["Fake", "acme"] });
  });

  it("PUT sai: invalid_input, invalid_owner + index (tính dòng trống), too_many; không đổi danh sách đã lưu", async () => {
    await setOwners(["fake"]);
    for (const [body, expected] of [
      [{ owners: [1] }, { error: "invalid_input" }],
      [{ owners: ["fake"], extra: true }, { error: "invalid_input" }],
      [{}, { error: "invalid_input" }],
      [{ owners: ["fake", "", "bad owner"] }, { error: "invalid_owner", index: 2 }],
      [{ owners: Array.from({ length: 51 }, (_, i) => `o${i}`) }, { error: "too_many" }],
    ] as const) {
      const res = await send("PUT", "/api/projects/member-owners", cookies.A, body);
      expect([res.status, await res.json()]).toEqual([400, expected]);
    }
    expect(await (await get("/api/projects/member-owners", cookies.A)).json()).toEqual({ owners: ["fake"] });
  });

  it("member thêm board của owner được phép: được cấp board, Thêm bởi là member; board trong phạm vi → already_tracked", async () => {
    await setOwners(["fake"]);
    const inspected = await inspect(url("fake", 2), cookies.MT);
    expect(inspected.status).toBe(200);
    expect(await inspected.json()).toMatchObject({ project: { owner: "fake", number: 2, title: "Bảng thứ hai" } });
    const added = await add(url("fake", 2), cookies.MT);
    expect([added.status, await added.json()]).toEqual([200, { seq: 2, reactivated: false }]);
    expect(grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    expect(new SqliteTrackingRepository(deps.storage).getProject("org:fake/2")?.addedBy?.userId).toBe(ids.MT);
    const dup = await inspect(url("fake", 2), cookies.MT);
    expect([dup.status, await dup.json()]).toEqual([409, { error: "already_tracked", seq: 2, source: "app" }]);
  });

  it("board đang theo dõi ngoài phạm vi → 409 tracked_not_granted không seq/source; owner khác → owner_not_allowed; admin không đổi", async () => {
    await setOwners(["fake"]);
    const byAdmin = await add(url("fake", 3), cookies.A);
    expect([byAdmin.status, await byAdmin.json()]).toEqual([200, { seq: 2, reactivated: false }]);
    expect(grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    // 119: `tracked_not_granted` chỉ còn ở board hạn chế (board admin thêm mặc định không hạn chế).
    new SqliteTrackingRepository(deps.storage).setProjectRestricted("org:fake/3", true);
    for (const res of [await inspect(url("fake", 3), cookies.MT), await add(url("fake", 3), cookies.MT)]) {
      expect([res.status, await res.text()]).toEqual([409, JSON.stringify({ error: "tracked_not_granted" })]);
    }
    const other = await inspect(url("other", 3), cookies.MT);
    expect([other.status, await other.json()]).toEqual([409, { error: "owner_not_allowed" }]);
    // Admin: owner ngoài danh sách vẫn kiểm/thêm được; board đã theo dõi → already_tracked như 013b.
    expect((await inspect(url("other", 3), cookies.A)).status).toBe(200);
    const adminDup = await inspect(url("fake", 3), cookies.A);
    expect([adminDup.status, await adminDup.json()]).toEqual([409, { error: "already_tracked", seq: 2, source: "app" }]);
  });

  it("member không tool 403 ở cả bốn route; không phiên 401; thiếu JSON 415; handler không chạy", async () => {
    await setOwners(["fake"]);
    for (const res of [await inspect(url("fake", 2), cookies.MN), await add(url("fake", 2), cookies.MN), await setOwners(["x"], cookies.MN), await get("/api/projects/member-owners", cookies.MN)]) {
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    for (const res of [await inspect(url("fake", 2), undefined, { env: LAN }), await add(url("fake", 2), undefined, { env: LAN })]) expect(res.status).toBe(401);
    for (const res of [await inspect(url("fake", 2), cookies.MT, { json: false }), await add(url("fake", 2), cookies.MT, { json: false })]) {
      expect([res.status, await res.json()]).toEqual([415, { error: "unsupported_media_type" }]);
    }
    expect(tracked()).toEqual(["org:fake/1"]);
  });
});

describe("119 AC-12 HTTP: inspect/add trả self_grantable", () => {
  const send = (p: string, c: string, body: unknown) => app.request(p, { method: "POST", headers: { ...JSON_HEADERS, cookie: c }, body: JSON.stringify(body) }, LOOPBACK);
  const url = (owner: string, n: number) => `https://ghes.example/orgs/${owner}/projects/${n}`;
  const tracking = () => new SqliteTrackingRepository(deps.storage);

  beforeEach(async () => {
    const owners = await app.request("/api/projects/member-owners", { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookies.A }, body: JSON.stringify({ owners: ["fake"] }) }, LOOPBACK);
    expect(owners.status).toBe(200);
    tracking().insertProject({ id: "org:fake/2", owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: "2026-12-01T00:00:00.000Z" } });
    tracking().setProjectTitle("org:fake/2", "Bảng thứ hai");
    setAccess.set(ids.MT, [{ tool: "translator", projects: [] }]);
  });

  it("board đang theo dõi ngoài phạm vi, không hạn chế → 409 { error, title } đúng thân (không seq, không source); title chưa biết → null; không ghi", async () => {
    for (const p of ["/api/projects/inspect", "/api/projects"]) {
      const res = await send(p, cookies.MT, { url: url("fake", 2), statusField: null, closedStatuses: [] });
      expect([p, res.status, await res.text()]).toEqual([p, 409, JSON.stringify({ error: "self_grantable", title: "Bảng thứ hai" })]);
    }
    tracking().insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    const untitled = await send("/api/projects/inspect", cookies.MT, { url: url("fake", 3) });
    expect([untitled.status, await untitled.json()]).toEqual([409, { error: "self_grantable", title: null }]);
    expect(new SqliteUserAccessRepository(deps.storage).grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: [] }]);
    expect(tracking().listSelfGrants(["org:fake/2", "org:fake/3"]).size).toBe(0);
  });

  it("admin không bao giờ nhận self_grantable", async () => {
    const res = await send("/api/projects/inspect", cookies.A, { url: url("fake", 2) });
    expect([res.status, await res.json()]).toEqual([409, { error: "already_tracked", seq: 2, source: "app" }]);
  });

  it("POST /api/projects/self-grant: ánh xạ D-8 đúng thân; member được cấp board, giữ quyền cũ; lần hai already_tracked", async () => {
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/1"] }]);
    const granted = await send("/api/projects/self-grant", cookies.MT, { url: url("fake", 2) });
    expect([granted.status, await granted.text()]).toEqual([200, JSON.stringify({ seq: 2 })]);
    expect(new SqliteUserAccessRepository(deps.storage).grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
    expect([...(tracking().listSelfGrants(["org:fake/2"]).get("org:fake/2") ?? [])].map((g) => g.userId)).toEqual([ids.MT]);
    const again = await send("/api/projects/self-grant", cookies.MT, { url: url("fake", 2) });
    expect([again.status, await again.text()]).toEqual([409, JSON.stringify({ error: "already_tracked", seq: 2, source: "app" })]);

    tracking().insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null, restricted: true });
    tracking().insertProject({ id: "org:other/4", owner: "other", ownerType: "org", number: 4, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    const cases: Array<[unknown, number, unknown]> = [
      [{ url: url("fake", 3) }, 409, { error: "tracked_not_granted" }],
      [{ url: url("other", 4) }, 409, { error: "owner_not_allowed" }],
      [{ url: url("fake", 9) }, 409, { error: "not_tracked" }],
      [{ url: "abc" }, 400, { error: "invalid_url" }],
      [{ url: 5 }, 400, { error: "invalid_input" }],
      [{ url: url("fake", 2), extra: 1 }, 400, { error: "invalid_input" }],
      [{}, 400, { error: "invalid_input" }],
    ];
    for (const [body, status, json] of cases) {
      const res = await send("/api/projects/self-grant", cookies.MT, body);
      expect([body, res.status, await res.json()]).toEqual([body, status, json]);
    }
    expect(new SqliteUserAccessRepository(deps.storage).grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }]);
  });

  it("POST /api/projects/self-grant: thiếu JSON 415; member không translator 403", async () => {
    const noJson = await app.request("/api/projects/self-grant", { method: "POST", headers: { cookie: cookies.MT }, body: JSON.stringify({ url: url("fake", 2) }) }, LOOPBACK);
    expect(noJson.status).toBe(415);
    const denied = await send("/api/projects/self-grant", cookies.MN, { url: url("fake", 2) });
    expect([denied.status, await denied.json()]).toEqual([403, { error: "forbidden" }]);
    expect(tracking().listSelfGrants(["org:fake/2"]).size).toBe(0);
  });

  it("PUT /api/projects/:seq/restricted: admin 200 { seq, restricted }; thân sai 400; :seq abc/99 404; member 403; GET manage đọc lại cờ", async () => {
    const put = (p: string, c: string, body: unknown) => app.request(p, { method: "PUT", headers: { ...JSON_HEADERS, cookie: c }, body: JSON.stringify(body) }, LOOPBACK);
    const on = await put("/api/projects/2/restricted", cookies.A, { restricted: true });
    expect([on.status, await on.text()]).toEqual([200, JSON.stringify({ seq: 2, restricted: true })]);
    const manage = (await (await app.request("/api/projects/manage", { headers: { cookie: cookies.A } }, LOOPBACK)).json()) as { projects: Array<{ seq: number; restricted: boolean }> };
    expect(manage.projects.map((p) => [p.seq, p.restricted])).toEqual([
      [1, false],
      [2, true],
    ]);
    const refused = await send("/api/projects/self-grant", cookies.MT, { url: url("fake", 2) });
    expect([refused.status, await refused.text()]).toEqual([409, JSON.stringify({ error: "tracked_not_granted" })]);
    for (const body of [{ restricted: "yes" }, {}, { restricted: true, extra: 1 }]) {
      const res = await put("/api/projects/2/restricted", cookies.A, body);
      expect([body, res.status, await res.json()]).toEqual([body, 400, { error: "invalid_input" }]);
    }
    for (const p of ["/api/projects/abc/restricted", "/api/projects/99/restricted", "/api/projects/0/restricted"]) {
      const res = await put(p, cookies.A, { restricted: false });
      expect([p, res.status, await res.json()]).toEqual([p, 404, { error: "project_not_found" }]);
    }
    for (const c of [cookies.MT, cookies.MN]) {
      const res = await put("/api/projects/2/restricted", c, { restricted: false });
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect(tracking().getProject("org:fake/2")?.restricted).toBe(true);
    const off = await put("/api/projects/1/restricted", cookies.A, { restricted: false });
    expect([off.status, await off.json()]).toEqual([200, { seq: 1, restricted: false }]);
  });
});

describe("120a AC-14 HTTP: màn project, mốc đã xem, xem trước gỡ, gỡ board", () => {
  const send = (method: string, p: string, c: string | undefined, body?: unknown, opts: { json?: boolean; env?: object } = {}) =>
    app.request(
      p,
      { method, headers: { ...(opts.json !== false && body !== undefined ? JSON_HEADERS : {}), ...(c ? { cookie: c } : {}) }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) },
      opts.env ?? LOOPBACK,
    );
  const get = (p: string, c: string) => app.request(p, { headers: { cookie: c } }, LOOPBACK);
  const tracking = () => new SqliteTrackingRepository(deps.storage);
  const P2 = "org:fake/2";
  const T1 = "2026-11-30T02:15:00.000Z";

  beforeEach(() => {
    deps.harness!.clock.set("2026-12-01T03:00:00Z");
    // P2: board thêm trong app bởi MT, MT được cấp (như 118).
    tracking().insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: ids.MT, at: T1 } });
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/1", P2] }]);
  });

  it("GET /api/projects/manage: admin 200 (board theo seq, Thêm bởi, mục mới); member 403; PUT seen lưu mốc, huy hiệu về 0", async () => {
    const res = await get("/api/projects/manage", cookies.A);
    expect(res.status).toBe(200);
    const view = (await res.json()) as { asOf: string; seenUpTo: string | null; newCount: number; projects: Array<{ seq: number; source: string; memberCount: number; activity: unknown[] }> };
    expect(view).toMatchObject({ asOf: "2026-12-01T03:00:00.000Z", seenUpTo: null, newCount: 1 });
    expect(view.projects.map((p) => [p.seq, p.source, p.memberCount])).toEqual([
      [1, "config", 1],
      [2, "app", 1],
    ]);
    expect(view.projects[1]?.activity).toEqual([{ kind: "added", userId: ids.MT, username: "thanh-vien-a", at: T1, isNew: true }]);
    for (const c of [cookies.MT, cookies.MN]) {
      const denied = await get("/api/projects/manage", c);
      expect([denied.status, await denied.json()]).toEqual([403, { error: "forbidden" }]);
    }
    const seen = await send("PUT", "/api/projects/manage/seen", cookies.A, { upTo: view.asOf });
    expect([seen.status, await seen.json()]).toEqual([200, { seenUpTo: view.asOf }]);
    expect(await (await get("/api/projects/manage", cookies.A)).json()).toMatchObject({ seenUpTo: view.asOf, newCount: 0 });
  });

  it("PUT seen: thân thiếu, trường thừa, upTo không ISO, upTo > now → 400 invalid_input; quá trần byte → 400; member 403; thiếu JSON 415", async () => {
    for (const body of [{}, { upTo: "2026-12-01T00:00:00Z", extra: 1 }, { upTo: "hôm qua" }, { upTo: "2026-12-01T03:00:00.001Z" }, "not json", { upTo: `2026-12-01T00:00:00Z${" ".repeat(2000)}` }]) {
      const res = await send("PUT", "/api/projects/manage/seen", cookies.A, body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await (await get("/api/projects/manage", cookies.A)).json()).toMatchObject({ seenUpTo: null });
    for (const c of [cookies.MT, cookies.MN]) {
      const res = await send("PUT", "/api/projects/manage/seen", c, { upTo: "2026-12-01T00:00:00Z" });
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect((await send("PUT", "/api/projects/manage/seen", cookies.A, { upTo: "2026-12-01T00:00:00Z" }, { json: false })).status).toBe(415);
  });

  it("GET /api/projects/:seq/removal: memberCount chỉ cho admin; member bị từ chối có reason; ngoài phạm vi, không có, seq sai → 404", async () => {
    const admin = await get("/api/projects/2/removal", cookies.A);
    expect([admin.status, await admin.json()]).toEqual([200, { seq: 2, title: null, removable: true, purge: 0, keep: 0, memberCount: 1 }]);
    const config = await get("/api/projects/1/removal", cookies.A);
    expect([config.status, await config.json()]).toEqual([200, { seq: 1, title: null, removable: false, reason: "config_project" }]);
    const mine = await get("/api/projects/2/removal", cookies.MT);
    expect([mine.status, await mine.json()]).toEqual([200, { seq: 2, title: null, removable: true, purge: 0, keep: 0 }]);
    setAccess.set(ids.MN, [{ tool: "translator", projects: [P2] }]);
    const shared = await get("/api/projects/2/removal", cookies.MT);
    expect([shared.status, await shared.json()]).toEqual([200, { seq: 2, title: null, removable: false, reason: "shared_with_others" }]);
    const notAdder = await get("/api/projects/2/removal", cookies.MN);
    expect(await notAdder.json()).toEqual({ seq: 2, title: null, removable: false, reason: "not_adder" });
    setAccess.set(ids.MN, [{ tool: "translator", projects: [] }]);
    for (const [p, c] of [["/api/projects/2/removal", cookies.MN], ["/api/projects/99/removal", cookies.A], ["/api/projects/0/removal", cookies.A], ["/api/projects/abc/removal", cookies.A]] as const) {
      const res = await get(p, c);
      expect([p, res.status, await res.json()]).toEqual([p, 404, { error: "project_not_found" }]);
    }
    setAccess.set(ids.MN, []);
    expect((await get("/api/projects/2/removal", cookies.MN)).status).toBe(403);
  });

  it("DELETE /api/projects/:seq: 409 theo lý do, 404 ngoài phạm vi/không có, 200 gỡ (mất quyền), lần hai 404; thân khác rỗng/{} → 400", async () => {
    setAccess.set(ids.MN, [{ tool: "translator", projects: [P2] }]);
    const cases: Array<[string, string, number, unknown]> = [
      ["/api/projects/1", cookies.A, 409, { error: "config_project" }],
      ["/api/projects/2", cookies.MT, 409, { error: "shared_with_others" }],
      ["/api/projects/2", cookies.MN, 409, { error: "not_adder" }],
      ["/api/projects/1", cookies.MN, 404, { error: "project_not_found" }],
      ["/api/projects/99", cookies.MT, 404, { error: "project_not_found" }],
      ["/api/projects/abc", cookies.A, 404, { error: "project_not_found" }],
    ];
    for (const [p, c, status, body] of cases) {
      const res = await send("DELETE", p, c);
      expect([p, res.status, await res.json()]).toEqual([p, status, body]);
    }
    const badBody = await send("DELETE", "/api/projects/2", cookies.A, { force: true });
    expect([badBody.status, await badBody.json()]).toEqual([400, { error: "invalid_input" }]);
    expect(tracking().getProject(P2)?.removedAt).toBeNull();
    const removed = await send("DELETE", "/api/projects/2", cookies.A, {});
    expect([removed.status, await removed.json()]).toEqual([200, { seq: 2, purgedIssues: 0, keptIssues: 0 }]);
    expect(new SqliteUserAccessRepository(deps.storage).grantsOf(ids.MN)).toEqual([{ tool: "translator", projects: [] }]);
    const again = await send("DELETE", "/api/projects/2", cookies.A);
    expect([again.status, await again.json()]).toEqual([404, { error: "project_not_found" }]);
  });

  it("member là người thêm, chỉ mình xem → 200; member không tool 403 ở cả bốn route; không phiên 401", async () => {
    for (const res of [
      await get("/api/projects/manage", cookies.MN),
      await send("PUT", "/api/projects/manage/seen", cookies.MN, { upTo: "2026-12-01T00:00:00Z" }),
      await get("/api/projects/2/removal", cookies.MN),
      await send("DELETE", "/api/projects/2", cookies.MN),
    ]) {
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect((await send("DELETE", "/api/projects/2", undefined, undefined, { env: LAN })).status).toBe(401);
    const removed = await send("DELETE", "/api/projects/2", cookies.MT);
    expect([removed.status, await removed.json()]).toEqual([200, { seq: 2, purgedIssues: 0, keptIssues: 0 }]);
    expect(new SqliteUserAccessRepository(deps.storage).grantsOf(ids.MT)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
  });

  it("tín hiệu đẩy: DELETE 2xx và PUT seen 2xx phát chủ đề translator (gồm translator.projects); 409/404/400 và GET không phát", async () => {
    const topics: string[][] = [];
    const original = deps.pushHub.signal.bind(deps.pushHub);
    deps.pushHub.signal = (t, target) => {
      topics.push([...t]);
      original(t, target);
    };
    await get("/api/projects/manage", cookies.A);
    await get("/api/projects/2/removal", cookies.A);
    await send("DELETE", "/api/projects/1", cookies.A);
    await send("DELETE", "/api/projects/99", cookies.A);
    await send("PUT", "/api/projects/manage/seen", cookies.A, { upTo: "2030-01-01T00:00:00Z" });
    expect(topics).toEqual([]);
    await send("PUT", "/api/projects/manage/seen", cookies.A, { upTo: "2026-12-01T00:00:00Z" });
    await send("DELETE", "/api/projects/2", cookies.A);
    expect(topics).toHaveLength(2);
    for (const t of topics) expect(t).toEqual(expect.arrayContaining(["translator.projects", "translator.issues", "translator.queue"]));
  });

  it("GET /api/backlog: project.addedByMe theo người gọi", async () => {
    const mine = (await (await get("/api/backlog?project=2", cookies.MT)).json()) as { project: { addedByMe: boolean } };
    expect(mine.project.addedByMe).toBe(true);
    const admin = (await (await get("/api/backlog?project=2", cookies.A)).json()) as { project: { addedByMe: boolean } };
    expect(admin.project.addedByMe).toBe(false);
    const config = (await (await get("/api/backlog?project=1", cookies.MT)).json()) as { project: { addedByMe: boolean } };
    expect(config.project.addedByMe).toBe(false);
  });
});

describe("120b AC-7 HTTP: kiểm và sửa quy tắc đóng (scoped)", () => {
  const send = (method: string, p: string, c: string | undefined, body?: unknown, opts: { json?: boolean; env?: object } = {}) =>
    app.request(
      p,
      { method, headers: { ...(opts.json !== false && body !== undefined ? JSON_HEADERS : {}), ...(c ? { cookie: c } : {}) }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) },
      opts.env ?? LOOPBACK,
    );
  const inspect = (seq: string | number, c: string | undefined, body: unknown = {}) => send("POST", `/api/projects/${seq}/close-rule/inspect`, c, body);
  const put = (seq: string | number, c: string | undefined, body: unknown) => send("PUT", `/api/projects/${seq}/close-rule`, c, body);
  const tracking = () => new SqliteTrackingRepository(deps.storage);
  const P2 = "org:fake/2";
  const T1 = "2026-11-30T02:15:00.000Z";
  const RULE_DONE = { statusField: "Status", closedStatuses: ["Done"] };

  beforeEach(() => {
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 2 }, { title: "Bảng thứ hai", issues: [], statusOptions: ["Todo", "Doing", "Done", "Verified"] });
    // P2: board thêm trong app bởi MT với quy tắc Status/Done, MT được cấp (như 118).
    tracking().insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: ids.MT, at: T1 } });
    setAccess.set(ids.MT, [{ tool: "translator", projects: ["org:fake/1", P2] }]);
  });

  it("inspect 200: quy tắc đang lưu, field của board, gợi ý; thân rỗng hoặc {}", async () => {
    const expected = {
      seq: 2,
      title: "Bảng thứ hai",
      rule: RULE_DONE,
      fields: [{ name: "Status", options: ["Todo", "Doing", "Done", "Verified"] }],
      suggestion: RULE_DONE,
    };
    for (const body of [{}, ""]) {
      const res = await inspect(2, cookies.A, body);
      expect([res.status, await res.json()]).toEqual([200, expected]);
    }
    const mine = await inspect(2, cookies.MT);
    expect([mine.status, await mine.json()]).toEqual([200, expected]);
    tracking().setCloseRule(P2, { statusField: "Status", closedStatuses: [] });
    expect(await (await inspect(2, cookies.A)).json()).toMatchObject({ rule: { statusField: null, closedStatuses: [] } });
    const bad = await inspect(2, cookies.A, { seq: 2 });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
  });

  it("inspect: 409 theo lý do, 404 ngoài phạm vi/không có/seq sai, 502 khi GitHub lỗi hoặc không thấy board", async () => {
    setAccess.set(ids.MN, [{ tool: "translator", projects: [P2] }]);
    const cases: Array<[string | number, string, number, unknown]> = [
      [1, cookies.A, 409, { error: "config_project" }],
      [2, cookies.MT, 409, { error: "shared_with_others" }],
      [2, cookies.MN, 409, { error: "not_adder" }],
      [1, cookies.MN, 404, { error: "project_not_found" }],
      [99, cookies.A, 404, { error: "project_not_found" }],
      [0, cookies.A, 404, { error: "project_not_found" }],
      ["abc", cookies.A, 404, { error: "project_not_found" }],
    ];
    for (const [seq, c, status, body] of cases) {
      const res = await inspect(seq, c);
      expect([seq, res.status, await res.json()]).toEqual([seq, status, body]);
    }
    deps.harness!.github.failNext(1, "network");
    const failed = await inspect(2, cookies.A);
    expect([failed.status, await failed.json()]).toEqual([502, { error: "github_failed", reason: "network" }]);
    tracking().insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    const missing = await inspect(3, cookies.A);
    expect([missing.status, await missing.json()]).toEqual([502, { error: "github_failed", reason: "project_not_found" }]);
  });

  it("PUT 200 ghi quy tắc (changed true), cùng quy tắc → changed false; không dùng field → statusField null", async () => {
    const changed = await put(2, cookies.A, { statusField: "Status", closedStatuses: ["Done", "Verified"] });
    expect([changed.status, await changed.json()]).toEqual([200, { seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: true }]);
    expect(tracking().getProject(P2)).toMatchObject({ statusField: "Status", closedStatuses: ["Done", "Verified"] });
    const same = await put(2, cookies.MT, { statusField: "Status", closedStatuses: ["Done", "Verified"] });
    expect([same.status, await same.json()]).toEqual([200, { seq: 2, rule: { statusField: "Status", closedStatuses: ["Done", "Verified"] }, changed: false }]);
    const none = await put(2, cookies.MT, { statusField: null, closedStatuses: [] });
    expect([none.status, await none.json()]).toEqual([200, { seq: 2, rule: { statusField: null, closedStatuses: [] }, changed: true }]);
    expect(tracking().getProject(P2)).toMatchObject({ statusField: "Status", closedStatuses: [] });
  });

  it("PUT: thân thiếu trường, trường thừa, statusField \"\", option \"\", không JSON → 400 invalid_input; null + cột → closed_without_field; không ghi", async () => {
    for (const body of [
      {},
      { statusField: "Status" },
      { closedStatuses: ["Done"] },
      { ...RULE_DONE, extra: 1 },
      { statusField: "", closedStatuses: [] },
      { statusField: "Status", closedStatuses: [""] },
      { statusField: "Status", closedStatuses: "Done" },
      "not json",
    ]) {
      const res = await put(2, cookies.A, body);
      expect([JSON.stringify(body), res.status, await res.json()]).toEqual([JSON.stringify(body), 400, { error: "invalid_input" }]);
    }
    const noField = await put(2, cookies.A, { statusField: null, closedStatuses: ["Done"] });
    expect([noField.status, await noField.json()]).toEqual([400, { error: "closed_without_field" }]);
    expect(tracking().getProject(P2)).toMatchObject(RULE_DONE);
  });

  it("PUT: 409 theo lý do, 404 ngoài phạm vi/không có/seq sai; admin sửa được bất kể người xem", async () => {
    setAccess.set(ids.MN, [{ tool: "translator", projects: [P2] }]);
    const cases: Array<[string | number, string, number, unknown]> = [
      [1, cookies.A, 409, { error: "config_project" }],
      [2, cookies.MT, 409, { error: "shared_with_others" }],
      [2, cookies.MN, 409, { error: "not_adder" }],
      [1, cookies.MN, 404, { error: "project_not_found" }],
      [99, cookies.MT, 404, { error: "project_not_found" }],
      [0, cookies.A, 404, { error: "project_not_found" }],
      ["abc", cookies.A, 404, { error: "project_not_found" }],
    ];
    const rule = { statusField: "Status", closedStatuses: ["Verified"] };
    for (const [seq, c, status, body] of cases) {
      const res = await put(seq, c, rule);
      expect([seq, res.status, await res.json()]).toEqual([seq, status, body]);
    }
    expect(tracking().getProject(P2)).toMatchObject(RULE_DONE);
    const admin = await put(2, cookies.A, rule);
    expect([admin.status, await admin.json()]).toEqual([200, { seq: 2, rule, changed: true }]);
  });

  it("member không có translator → 403 ở cả hai route; không phiên 401; thiếu JSON → 415", async () => {
    for (const res of [await inspect(2, cookies.MN), await put(2, cookies.MN, RULE_DONE)]) {
      expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    }
    expect((await send("PUT", "/api/projects/2/close-rule", undefined, RULE_DONE, { env: LAN })).status).toBe(401);
    expect((await send("PUT", "/api/projects/2/close-rule", cookies.A, RULE_DONE, { json: false })).status).toBe(415);
  });

  it("tín hiệu đẩy: PUT 2xx (kể cả changed false) phát chủ đề translator; 4xx không phát", async () => {
    const topics: string[][] = [];
    const original = deps.pushHub.signal.bind(deps.pushHub);
    deps.pushHub.signal = (t, target) => {
      topics.push([...t]);
      original(t, target);
    };
    await put(1, cookies.A, RULE_DONE);
    await put(99, cookies.A, RULE_DONE);
    await put(2, cookies.A, { statusField: null, closedStatuses: ["Done"] });
    expect(topics).toEqual([]);
    await put(2, cookies.A, RULE_DONE);
    expect(topics).toHaveLength(1);
    expect(topics[0]).toEqual(expect.arrayContaining(["translator.projects", "translator.issues", "translator.queue"]));
  });
});
