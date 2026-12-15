import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { SetUserAccess } from "../../contexts/identity-access/application/set-user-access.ts";
import { SqliteUserAccessRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-access-repository.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../../contexts/identity-access/infrastructure/scrypt-password-hasher.ts";
import { SqliteUserAccountRepository } from "../../contexts/identity-access/infrastructure/sqlite-user-account-repository.ts";
import { SqliteTrackingRepository } from "../../tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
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
    expect(await session(cookies.A)).toEqual({ state: "authenticated", user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }] } });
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

  it("member: /api/unread và /api/onboarding → 403, handler không chạy", async () => {
    const calls: string[] = [];
    const u = deps.queries.unread;
    const o = deps.queries.onboarding;
    const orig = { u: u.get, o: o.get };
    u.get = (input) => (calls.push("unread"), orig.u.call(u, input));
    o.get = () => (calls.push("onboarding"), orig.o.call(o));
    try {
      for (const p of ["/api/unread", "/api/onboarding"]) {
        const res = await get(p, cookies.MT);
        expect([p, res.status]).toEqual([p, 403]);
        expect(await res.json()).toEqual({ error: "forbidden" });
      }
      expect(calls).toEqual([]);
      for (const p of ["/api/unread", "/api/onboarding"]) expect((await get(p, cookies.A)).status, p).toBe(200);
    } finally {
      u.get = orig.u;
      o.get = orig.o;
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
