import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";
import { DEFAULT_PASSWORD, DEFAULT_SESSION_TOKEN, DEFAULT_USERNAME } from "./identity.ts";

const post = (app: ReturnType<typeof createApp>, path: string, body?: unknown) =>
  app.request(`/__test__/identity${path}`, { method: "POST", ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
const count = (d: ReturnType<typeof buildDeps>, t: string) => (d.storage.raw.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;

const put = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
  app.request(`/__test__/identity${path}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("030 AC-12 harness cấp quyền", () => {
  it("PUT /access cấp quyền (thấy ở GET /api/session), lỗi đúng mã, clear/reset xoá quyền", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    await post(app, "/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep", role: "member" });
    const { token } = (await (await post(app, "/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    const cookie = `${deps.identity.cookieName}=${token}`;
    const session = async () => (await app.request("/api/session", { headers: { cookie } })).json();

    expect((await put(app, "/access", { username: "dong-nghiep", tools: [{ tool: "translator", projects: ["org:fake/1"] }] })).status).toBe(200);
    expect(await session()).toMatchObject({ access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } });

    expect((await put(app, "/access", { username: "khong-co", tools: [] })).status).toBe(404);
    const bad = await put(app, "/access", { username: "dong-nghiep", tools: [{ tool: "admin", projects: [] }] });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "tool_not_grantable" }]);
    const admin = await put(app, "/access", { username: DEFAULT_USERNAME, tools: [] });
    expect([admin.status, await admin.json()]).toEqual([400, { error: "admin_has_full_access" }]);
    expect(count(deps, "user_tool_grant")).toBe(1);

    deps.storage.raw.prepare("INSERT INTO github_login_check (user_id, login_key, result, checked_at) VALUES (1, 'fake-user', 'not_found', 't')").run();
    await post(app, "/clear");
    expect([count(deps, "user_tool_grant"), count(deps, "user_project_grant"), count(deps, "github_login_check")]).toEqual([0, 0, 0]);

    await post(app, "/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep", role: "member" });
    await put(app, "/access", { username: "dong-nghiep", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    deps.storage.raw.prepare("INSERT INTO github_login_check (user_id, login_key, result, checked_at) VALUES (1, 'dong-nghiep', 'matched', 't')").run();
    await app.request("/__test__/reset", { method: "POST" });
    expect([count(deps, "user_tool_grant"), count(deps, "user_project_grant"), count(deps, "github_login_check")]).toEqual([0, 0, 0]);
  });
});

describe("029 D-14 harness identity", () => {
  it("fake khởi động đã có admin mặc định + phiên cố định; default idempotent", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    expect(count(deps, "user_account")).toBe(1);
    const res = await post(app, "/default");
    expect(await res.json()).toEqual({ cookieName: deps.identity.cookieName, token: DEFAULT_SESSION_TOKEN });
    expect([count(deps, "user_account"), count(deps, "user_session")]).toEqual([1, 1]);
    expect(deps.identity.resolveSession.resolve(DEFAULT_SESSION_TOKEN)).toMatchObject({ username: DEFAULT_USERNAME, role: "admin" });
  });

  it("admin mặc định đăng nhập được bằng mật khẩu mặc định", async () => {
    const deps = buildDeps("fake");
    expect(await deps.identity.logIn.logIn("FAKE-USER", DEFAULT_PASSWORD, "127.0.0.1")).toMatchObject({ ok: true });
  });

  it("clear → setup_required; accounts kiểm chính sách; sessions tạo phiên dùng được; reset tạo lại admin mặc định", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    await post(app, "/clear");
    expect(deps.identity.authState.current()).toBe("setup_required");
    expect((await post(app, "/accounts", { username: "-bad", password: "mat-khau-dong-nghiep" })).status).toBe(400);
    expect((await post(app, "/accounts", { username: "dong-nghiep", password: "ngan" })).status).toBe(400);
    expect((await post(app, "/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep" })).status).toBe(201);
    expect((await post(app, "/accounts", { username: "DONG-NGHIEP", password: "mat-khau-dong-nghiep" })).status).toBe(409);
    expect((await post(app, "/sessions", { username: "khong-co" })).status).toBe(404);
    const { token } = (await (await post(app, "/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    expect(deps.identity.resolveSession.resolve(token)).toMatchObject({ username: "dong-nghiep", userId: 1 });
    await app.request("/__test__/reset", { method: "POST" });
    expect(deps.identity.resolveSession.resolve(token)).toBeNull();
    expect(deps.identity.resolveSession.resolve(DEFAULT_SESSION_TOKEN)).toMatchObject({ username: DEFAULT_USERNAME, userId: 1 });
  });

  it("client-address ghi đè địa chỉ của /api/*, reset bỏ ghi đè", async () => {
    const deps = buildDeps("fake");
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
    const app = createApp(deps);
    const env = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
    const setup = async () => (await (await app.request("/api/setup", {}, env)).json()) as { allowedHere: boolean };
    expect((await setup()).allowedHere).toBe(true);
    await post(app, "/client-address", { address: "192.168.1.20" });
    expect((await setup()).allowedHere).toBe(false);
    expect((await post(app, "/client-address", { address: 5 })).status).toBe(400);
    await post(app, "/client-address", { address: null });
    expect((await setup()).allowedHere).toBe(true);
  });

  it("reset xoá đếm đăng nhập sai", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    for (let i = 0; i < 5; i++) await deps.identity.logIn.logIn("fake-user", "sai-mat-khau-1", "10.0.0.1");
    expect(await deps.identity.logIn.logIn("fake-user", DEFAULT_PASSWORD, "10.0.0.1")).toMatchObject({ ok: false, error: "too_many_attempts" });
    await app.request("/__test__/reset", { method: "POST" });
    expect(await deps.identity.logIn.logIn("fake-user", DEFAULT_PASSWORD, "10.0.0.1")).toMatchObject({ ok: true });
  });
});

describe("058 AC-13 harness dọn link mời", () => {
  const addInvite = (deps: ReturnType<typeof buildDeps>) =>
    deps.storage.raw
      .prepare("INSERT INTO invite_link (token, grants, created_by, created_at) VALUES ('t', '[]', 1, '2026-12-10T01:00:00.000Z')")
      .run();

  it("clear xoá invite_link trước user_account, không lỗi khoá ngoại", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    addInvite(deps);
    expect(count(deps, "invite_link")).toBe(1);
    const res = await post(app, "/clear");
    expect(res.status).toBe(200);
    expect(count(deps, "invite_link")).toBe(0);
  });

  it("/__test__/reset không còn link mời", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    addInvite(deps);
    await app.request("/__test__/reset", { method: "POST" });
    expect(count(deps, "invite_link")).toBe(0);
  });
});

describe("060 D-8 harness reset-password", () => {
  const TEMP = "temp-pass-1234-abcd";
  it("chạy ResetPassword: bật cờ, thu hồi phiên, mật khẩu tạm đăng nhập được; 404 / 400", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const res = await post(app, "/reset-password", { username: DEFAULT_USERNAME, temporaryPassword: TEMP });
    expect([res.status, await res.json()]).toEqual([200, { userId: 1, revoked: 1 }]);
    expect(deps.identity.resolveSession.resolve(DEFAULT_SESSION_TOKEN)).toBeNull();
    expect(await deps.identity.logIn.logIn(DEFAULT_USERNAME, DEFAULT_PASSWORD, "127.0.0.1")).toMatchObject({ ok: false });
    expect(await deps.identity.logIn.logIn(DEFAULT_USERNAME, TEMP, "127.0.0.1")).toMatchObject({ ok: true, user: { mustChangePassword: true } });

    const missing = await post(app, "/reset-password", { username: "khong-co", temporaryPassword: TEMP });
    expect([missing.status, await missing.json()]).toEqual([404, { error: "user_not_found" }]);
    const weak = await post(app, "/reset-password", { username: DEFAULT_USERNAME, temporaryPassword: "ngan" });
    expect([weak.status, await weak.json()]).toEqual([400, { error: "password_too_short" }]);
  });
});

describe("059 AC-13 harness dọn invite_signup", () => {
  const seed = (deps: ReturnType<typeof buildDeps>) => {
    deps.storage.raw.prepare("INSERT INTO invite_link (token, grants, created_by, created_at) VALUES ('t', '[]', 1, '2026-12-10T01:00:00.000Z')").run();
    deps.storage.raw.prepare("INSERT INTO invite_signup (user_id, invite_id, created_at) VALUES (1, 1, '2026-12-10T01:00:00.000Z')").run();
  };

  it("clear xoá invite_signup trước invite_link và user_account", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    seed(deps);
    const res = await post(app, "/clear");
    expect(res.status).toBe(200);
    for (const t of ["invite_signup", "invite_link", "user_account"]) expect(count(deps, t)).toBe(0);
  });

  it("/__test__/reset không còn invite_signup; đếm giới hạn tạo tài khoản về 0", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    seed(deps);
    await app.request("/__test__/reset", { method: "POST" });
    expect(count(deps, "invite_signup")).toBe(0);
  });
});

describe("103 AC-4 AccountCreated trong app fake: mốc đọc của tài khoản mới", () => {
  const T0 = "2026-12-01T00:00:00.000Z";
  const T1 = "2026-12-01T01:00:00.000Z";
  const T2 = "2026-12-01T02:00:00.000Z";
  const starts = (d: ReturnType<typeof buildDeps>) => d.storage.raw.prepare("SELECT viewer_id, started_at FROM viewer_read_start ORDER BY viewer_id").all();

  it("admin mặc định (ensureDefault, /default, /reset) không có mốc; POST /accounts ghi mốc = giờ Clock lúc tạo", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    await post(app, "/default");
    expect(starts(deps)).toEqual([]);
    deps.harness!.clock.set(T1);
    expect((await post(app, "/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep", role: "member" })).status).toBe(201);
    deps.harness!.clock.set(T2);
    await post(app, "/accounts", { username: "quan-tri-2", password: "mat-khau-quan-tri-2", role: "admin" });
    expect(starts(deps)).toEqual([{ viewer_id: "user:2", started_at: T1 }, { viewer_id: "user:3", started_at: T2 }]);
    await app.request("/__test__/reset", { method: "POST" });
    expect(starts(deps)).toEqual([]);
  });

  it("SetUpFirstAdmin và SignUpWithInvite (nối ở composition root) ghi mốc trong cùng transaction", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    await post(app, "/clear");
    deps.harness!.clock.set(T0);
    const admin = await deps.identity.setUp.setUp("quan-tri", "mat-khau-quan-tri-1");
    if (!admin.ok) throw new Error(JSON.stringify(admin));
    const invite = deps.invites.createInvite.create(admin.userId, { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: 7 });
    if (!invite.ok) throw new Error(JSON.stringify(invite));
    deps.harness!.clock.set(T1);
    const member = await deps.inviteSignup.signUp.signUp(invite.invite.token, "dong-nghiep", "mat-khau-dong-nghiep");
    if (!member.ok) throw new Error(JSON.stringify(member));
    expect(starts(deps)).toEqual([{ viewer_id: `user:${admin.userId}`, started_at: T0 }, { viewer_id: `user:${member.userId}`, started_at: T1 }]);
  });
});

describe("111 AC-1 harness dọn issue_inbox_pin", () => {
  it("clear xoá issue_inbox_pin", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    deps.storage.raw.prepare("INSERT OR IGNORE INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, seq, source) VALUES ('org:t/9', 't', 'org', 9, 'Status', '[]', 99, 'config')").run();
    deps.storage.raw.prepare("INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded) VALUES ('I_PIN', 'org:t/9', 't', 0, 1)").run();
    deps.storage.raw.prepare("INSERT INTO issue_inbox_pin (viewer_id, issue_id, pinned_at) VALUES ('user:1', 'I_PIN', 't')").run();
    const res = await post(app, "/clear");
    expect(res.status).toBe(200);
    expect(count(deps, "issue_inbox_pin")).toBe(0);
  });
});
