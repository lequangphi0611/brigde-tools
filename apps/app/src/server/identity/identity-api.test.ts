import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { createApp } from "../app.ts";

const PASSWORD = "mat-khau-admin-1";
const LOOPBACK = "127.0.0.1";
const LAN = "192.168.1.20";
const JSON_HEADERS = { "content-type": "application/json" };

let deps: Deps;
let app: ReturnType<typeof createApp>;
const COOKIE = () => deps.identity.cookieName;

const call = (method: string, path: string, opts: { body?: unknown; cookie?: string; from?: string; headers?: Record<string, string> } = {}) =>
  app.request(
    path,
    { method, headers: { ...(opts.body !== undefined ? JSON_HEADERS : method === "GET" ? {} : JSON_HEADERS), ...(opts.cookie ? { cookie: `${COOKIE()}=${opts.cookie}` } : {}), ...opts.headers }, ...(opts.body !== undefined ? { body: typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body) } : {}) },
    { incoming: { socket: { remoteAddress: opts.from ?? LOOPBACK } } },
  );
const tokenOf = (res: Response): string => new RegExp(`${COOKIE()}=([^;]+)`).exec(res.headers.get("set-cookie") ?? "")?.[1] ?? "";

/** App chưa có tài khoản nào (fake có thể đã có admin mặc định, 029 D-14). */
function emptyApp() {
  deps = buildDeps("fake");
  deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account; DELETE FROM sqlite_sequence WHERE name = 'user_account'");
  app = createApp(deps);
}
async function withAdmin(): Promise<string> {
  emptyApp();
  const res = await call("POST", "/api/setup", { body: { username: "octo-cat", password: PASSWORD } });
  expect(res.status).toBe(201);
  return tokenOf(res);
}
beforeEach(emptyApp);

describe("029 AC-12 GET/POST /api/setup", () => {
  it("máy server (127.0.0.1, ::1, ::ffff:127.0.0.1): allowedHere, gợi ý login của gh", async () => {
    for (const from of [LOOPBACK, "::1", "::ffff:127.0.0.1"]) {
      const res = await call("GET", "/api/setup", { from });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ allowedHere: true, suggestedUsername: "fake-user" });
    }
  });

  it("gh lỗi → suggestedUsername null", async () => {
    deps.harness!.github.failNext(1, "not_authenticated");
    expect(await (await call("GET", "/api/setup")).json()).toEqual({ allowedHere: true, suggestedUsername: null });
  });

  it("máy khác: allowedHere false dù có header giả loopback; không gọi gh", async () => {
    deps.harness!.github.failNext(1, "not_authenticated"); // nếu bị gọi thì sẽ tiêu thụ
    const res = await call("GET", "/api/setup", { from: LAN, headers: { host: "localhost", "x-forwarded-for": "127.0.0.1", forwarded: "for=127.0.0.1" } });
    expect(await res.json()).toEqual({ allowedHere: false, suggestedUsername: null });
    expect(await (await call("GET", "/api/setup")).json()).toEqual({ allowedHere: true, suggestedUsername: null }); // lần failNext vẫn còn
  });

  it("POST từ máy khác → 403 setup_local_only, không có tài khoản", async () => {
    const res = await call("POST", "/api/setup", { from: LAN, body: { username: "octo-cat", password: PASSWORD } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "setup_local_only" });
    expect(deps.identity.authState.accountCount()).toBe(0);
  });

  it("POST từ loopback: 201, cookie đúng thuộc tính, đăng nhập luôn; sau đó GET/POST → 409", async () => {
    const res = await call("POST", "/api/setup", { body: { username: "octo-cat", password: PASSWORD } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }, { tool: "todo" }] } });
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(new RegExp(`^bt_session_\\d+=[A-Za-z0-9_-]{43}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000$`));
    expect(cookie).not.toContain("Secure");
    expect(await (await call("GET", "/api/session", { cookie: tokenOf(res) })).json()).toEqual({ state: "authenticated", user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }, { tool: "todo" }] } });
    for (const r of [await call("GET", "/api/setup"), await call("POST", "/api/setup", { body: { username: "x", password: PASSWORD } })]) {
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "already_set_up" });
    }
  });

  it("body sai → 400 invalid_input / invalid_username / password_too_short", async () => {
    const cases: Array<[unknown, string]> = [
      [{ username: "octo-cat" }, "invalid_input"],
      ["không phải json", "invalid_input"],
      [{ username: "-bad", password: PASSWORD }, "invalid_username"],
      [{ username: "octo-cat", password: "ngan" }, "password_too_short"],
    ];
    for (const [body, error] of cases) {
      const res = await call("POST", "/api/setup", { body });
      expect(res.status, error).toBe(400);
      expect(await res.json()).toEqual({ error });
    }
    expect(deps.identity.authState.accountCount()).toBe(0);
  });

  it("thiếu Content-Type JSON → 415", async () => {
    const res = await app.request("/api/setup", { method: "POST", body: "a=b" }, { incoming: { socket: { remoteAddress: LOOPBACK } } });
    expect(res.status).toBe(415);
  });
});

describe("029 AC-13 /api/session", () => {
  it("GET: setup_required theo máy; anonymous; authenticated", async () => {
    expect(await (await call("GET", "/api/session")).json()).toEqual({ state: "setup_required", setupAllowedHere: true });
    expect(await (await call("GET", "/api/session", { from: LAN })).json()).toEqual({ state: "setup_required", setupAllowedHere: false });
    const token = await withAdmin();
    expect(await (await call("GET", "/api/session")).json()).toEqual({ state: "anonymous" });
    expect(await (await call("GET", "/api/session", { cookie: "sai" })).json()).toEqual({ state: "anonymous" });
    expect(await (await call("GET", "/api/session", { cookie: token })).json()).toEqual({ state: "authenticated", user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }, { tool: "todo" }] } });
  });

  it("POST đúng: 200 + cookie, không phân biệt hoa thường, từ máy khác vẫn được; sai: 401 invalid_credentials", async () => {
    await withAdmin();
    const ok = await call("POST", "/api/session", { from: LAN, body: { username: "OCTO-CAT", password: PASSWORD } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ user: { username: "octo-cat", role: "admin", mustChangePassword: false }, access: { tools: [{ tool: "translator", projects: "all" }, { tool: "worklog-assistant" }, { tool: "todo" }] } });
    expect(ok.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/);
    for (const body of [{ username: "octo-cat", password: "sai-mat-khau-1" }, { username: "khong-co", password: PASSWORD }]) {
      const res = await call("POST", "/api/session", { body });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "invalid_credentials" });
    }
    expect((await call("POST", "/api/session", { body: { username: "octo-cat" } })).status).toBe(400);
  });

  it("chưa có tài khoản → 409 setup_required", async () => {
    const res = await call("POST", "/api/session", { body: { username: "a", password: PASSWORD } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "setup_required" });
  });

  it("5 lần sai → lần 6 là 429 + Retry-After, kể cả mật khẩu đúng; máy khác vẫn vào được", async () => {
    await withAdmin();
    for (let i = 0; i < 5; i++) expect((await call("POST", "/api/session", { body: { username: "octo-cat", password: "sai-mat-khau-1" } })).status).toBe(401);
    const blocked = await call("POST", "/api/session", { body: { username: "octo-cat", password: PASSWORD } });
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: "too_many_attempts", retryAfterSec: 900 });
    expect(blocked.headers.get("retry-after")).toBe("900");
    expect((await call("POST", "/api/session", { from: LAN, body: { username: "octo-cat", password: PASSWORD } })).status).toBe(200);
  });

  it("DELETE: 204, cookie Max-Age=0, phiên đó mất hiệu lực; không cookie → 401", async () => {
    const token = await withAdmin();
    expect((await call("DELETE", "/api/session")).status).toBe(401);
    const res = await call("DELETE", "/api/session", { cookie: token });
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/^bt_session_\d+=; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0$/);
    expect(await (await call("GET", "/api/session", { cookie: token })).json()).toEqual({ state: "anonymous" });
  });
});

describe("029 AC-14 PUT /api/account/password", () => {
  const change = (cookie: string | undefined, body: unknown) => call("PUT", "/api/account/password", { ...(cookie ? { cookie } : {}), body });

  it("đúng: 200, cookie mới, cookie cũ mất hiệu lực", async () => {
    const old = await withAdmin();
    const res = await change(old, { currentPassword: PASSWORD, newPassword: "mat-khau-moi-12" });
    expect(res.status).toBe(200);
    const fresh = tokenOf(res);
    expect(fresh).not.toBe("");
    expect(await (await call("GET", "/api/session", { cookie: old })).json()).toEqual({ state: "anonymous" });
    expect(await (await call("GET", "/api/session", { cookie: fresh })).json()).toMatchObject({ state: "authenticated" });
    expect((await call("POST", "/api/session", { body: { username: "octo-cat", password: "mat-khau-moi-12" } })).status).toBe(200);
  });

  it("sai mật khẩu hiện tại → 400; chính sách; trùng; 5 lần sai → lần 6 là 429", async () => {
    const token = await withAdmin();
    const r = await change(token, { currentPassword: "sai-mat-khau-1", newPassword: "mat-khau-moi-12" });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "wrong_current_password" });
    expect(await (await change(token, { currentPassword: PASSWORD, newPassword: "ngan" })).json()).toEqual({ error: "password_too_short" });
    expect(await (await change(token, { currentPassword: PASSWORD, newPassword: PASSWORD })).json()).toEqual({ error: "password_unchanged" });
    for (let i = 0; i < 4; i++) expect((await change(token, { currentPassword: "sai-mat-khau-1", newPassword: "mat-khau-moi-12" })).status).toBe(400);
    const blocked = await change(token, { currentPassword: PASSWORD, newPassword: "mat-khau-moi-12" });
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: "too_many_attempts" });
  });

  it("không cookie → 401; body sai → 400", async () => {
    const token = await withAdmin();
    const r = await change(undefined, { currentPassword: PASSWORD, newPassword: "mat-khau-moi-12" });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "unauthenticated" });
    expect((await change(token, { currentPassword: PASSWORD })).status).toBe(400);
  });
});

describe("029 AC-16 GET /api/health", () => {
  it("công khai, mang app và build, giữ khoá ok", async () => {
    const res = await call("GET", "/api/health");
    expect(await res.json()).toEqual({ ok: true, app: "bridge-tools", build: { version: "dev", commit: null } });
  });
});

describe("029 AC-17 log [auth]", () => {
  it("ghi SETUP/LOGIN/LOGIN_FAIL/LOGOUT/PASSWORD_CHANGED, không chứa bí mật hay username đã gõ", async () => {
    const lines: string[] = [];
    emptyApp();
    deps = { ...deps, identity: { ...deps.identity, log: (l) => lines.push(l) } };
    app = createApp(deps);
    const setup = await call("POST", "/api/setup", { body: { username: "octo-cat", password: PASSWORD } });
    await call("POST", "/api/session", { body: { username: "go-nham-ten", password: "sai-mat-khau-1" }, from: "10.0.0.5" });
    const login = await call("POST", "/api/session", { body: { username: "octo-cat", password: PASSWORD } });
    const change = await call("PUT", "/api/account/password", { cookie: tokenOf(login), body: { currentPassword: PASSWORD, newPassword: "mat-khau-moi-12" } });
    await call("DELETE", "/api/session", { cookie: tokenOf(change) });
    expect(lines).toEqual([
      "[auth] SETUP user=1",
      "[auth] LOGIN_FAIL reason=invalid_credentials from=10.0.0.5",
      "[auth] LOGIN user=1",
      "[auth] PASSWORD_CHANGED user=1 revoked=2",
      "[auth] LOGOUT user=1",
    ]);
    const all = lines.join("\n");
    for (const secret of [PASSWORD, "mat-khau-moi-12", "sai-mat-khau-1", "go-nham-ten", tokenOf(setup), tokenOf(login), tokenOf(change), "scrypt$"]) expect(all).not.toContain(secret);
  });
});

describe("104 AC-8 HTTP /api/account/github-login + github của /api/unread", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

  async function setup() {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN } = await import("../../test-harness/identity.ts");
    await harness("POST", "/identity/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "member" });
    await harness("PUT", "/identity/access", { username: "dong-nghiep", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    const { token } = (await (await harness("POST", "/identity/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    deps.harness!.github.setUsers(["dn-github"]);
    return { admin: DEFAULT_SESSION_TOKEN, member: token };
  }

  it("GET trả của chính người gọi; PUT lưu + tra; /api/unread có github, các trường cũ không đổi", async () => {
    const { admin, member } = await setup();
    const unreadBefore = (await (await call("GET", "/api/unread", { cookie: member })).json()) as Record<string, unknown>;
    expect(unreadBefore).toMatchObject({ count: 0, items: [], github: { state: "unmatched" } });
    expect(Object.keys(unreadBefore).sort()).toEqual(["asOf", "count", "github", "items"]);

    const get = await call("GET", "/api/account/github-login", { cookie: member });
    expect(get.status).toBe(200);
    expect(await get.json()).toMatchObject({ login: "dong-nghiep", source: "username", status: { state: "not_found" } });

    const put = await call("PUT", "/api/account/github-login", { cookie: member, body: { login: "dn-github" } });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ login: "dn-github", source: "custom", status: { state: "matched", githubLogin: "dn-github" } });

    expect(await (await call("GET", "/api/account/github-login", { cookie: admin })).json()).toMatchObject({ login: "fake-user", source: "username", status: { state: "not_found" } });
    expect(await (await call("GET", "/api/unread", { cookie: member })).json()).toMatchObject({ count: 0, github: { state: "matched", login: "dn-github" } });
    expect(await (await call("GET", "/api/unread", { cookie: admin })).json()).toMatchObject({ github: { state: "unmatched" } });

    const back = await call("PUT", "/api/account/github-login", { cookie: member, body: { login: "" } });
    expect(await back.json()).toMatchObject({ login: "dong-nghiep", source: "username" });
    expect(await (await call("PUT", "/api/account/github-login", { cookie: member, body: { login: null } })).json()).toMatchObject({ source: "username" });
  });

  it("lỗi: cú pháp 400 invalid_github_login; thân sai 400 invalid_input; thiếu JSON 415; không cookie 401; buộc đổi mật khẩu 403", async () => {
    const { member } = await setup();
    await call("PUT", "/api/account/github-login", { cookie: member, body: { login: "dn-github" } });
    const bad = await call("PUT", "/api/account/github-login", { cookie: member, body: { login: "a b" } });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_github_login" }]);
    for (const body of [{}, { login: 5 }, { login: "x", userId: 1 }, "{"]) {
      const res = await call("PUT", "/api/account/github-login", { cookie: member, body });
      expect([res.status, await res.json()], JSON.stringify(body)).toEqual([400, { error: "invalid_input" }]);
    }
    expect(await (await call("GET", "/api/account/github-login", { cookie: member })).json()).toMatchObject({ login: "dn-github", source: "custom" });
    const noJson = await app.request("/api/account/github-login", { method: "PUT", headers: { cookie: `${COOKIE()}=${member}` }, body: JSON.stringify({ login: null }) });
    expect(noJson.status).toBe(415);
    expect((await call("GET", "/api/account/github-login")).status).toBe(401);
    expect((await call("PUT", "/api/account/github-login", { body: { login: null } })).status).toBe(401);
    await harness("POST", "/identity/reset-password", { username: "dong-nghiep", temporaryPassword: "mat-khau-tam-thoi-1" });
    const { token } = (await (await harness("POST", "/identity/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    const forced = await call("GET", "/api/account/github-login", { cookie: token });
    expect([forced.status, await forced.json()]).toEqual([403, { error: "password_change_required" }]);
  });
});

describe("105 AC-11 HTTP: chuông đã khớp lọc liên quan, chưa khớp như 104", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const NOW = "2026-12-01T03:00:00Z";
  const NOW_1 = "2026-12-01T03:01:00Z";
  const cmt = (nodeId: string, body: string, author: string) => ({ nodeId, author, body, createdAt: "2026-12-01T02:40:00Z", updatedAt: "2026-12-01T02:40:00Z" });
  const seed = (nodeId: string, number: number, over: Record<string, unknown> = {}) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `課題${nodeId}`, body: `本文${nodeId}`, assignees: [], updatedAt: "2026-12-01T02:00:00Z", comments: [], ...over,
  });
  const board = [
    seed("I_A", 12, { assignees: ["Fake-User"] }),
    seed("I_B", 13),
    seed("I_C", 14, { comments: [cmt("C_C1", "@fake-user 確認お願いします", "dong-nghiep")] }),
    seed("I_D", 15, { comments: [cmt("C_D1", "対応します。", "fake-user")] }),
    seed("I_E", 16, { comments: [cmt("C_E1", "`@fake-user` を参照", "tanaka")] }),
  ];

  it("fake-user khớp → count 3; DN chưa khớp → 5; Đánh dấu tất cả chỉ 3; I_B, I_E vẫn chưa đọc", async () => {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: NOW });
    await harness("POST", "/identity/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "admin" });
    const { token: dn } = (await (await harness("POST", "/identity/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    await harness("POST", "/github/users", { logins: ["fake-user"] });
    await harness("POST", "/clock", { now: NOW_1 });
    await harness("POST", "/github/issues", []);
    await harness("POST", "/poll");
    await harness("POST", "/github/issues", board);
    await harness("POST", "/poll");
    await harness("POST", "/translate");

    const mine = (await (await call("GET", "/api/unread", { cookie: admin })).json()) as { count: number; items: Array<{ id: string }>; asOf: string; github: unknown };
    expect(mine.github).toEqual({ state: "matched", login: "fake-user" });
    expect(mine.count).toBe(3);
    expect(mine.items.map((i) => i.id).sort()).toEqual(["I_A", "I_C", "I_D"]);
    expect(await (await call("GET", "/api/unread", { cookie: dn })).json()).toMatchObject({ count: 5, github: { state: "unmatched" } });

    const marked = await call("PUT", "/api/unread/mark-all-read", { cookie: admin, body: { upTo: mine.asOf } });
    expect([marked.status, await marked.json()]).toEqual([200, { marked: 3 }]);
    // 107: người đã khớp mặc định tab Liên quan; tab Tất cả để thấy cả I_B, I_E.
    const list = (await (await call("GET", "/api/issues?view=all", { cookie: admin })).json()) as { issues?: Array<{ id: string; unread: boolean }> } | Array<{ id: string; unread: boolean }>;
    const rows = Array.isArray(list) ? list : (list.issues ?? []);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.unread]))).toEqual({ I_A: false, I_B: true, I_C: false, I_D: false, I_E: true });
    expect(await (await call("GET", "/api/unread", { cookie: dn })).json()).toMatchObject({ count: 5 });
  });

  it("vừa được assign (cùng updatedAt): issue chỉ có mốc tải im lặng, chưa đọc với người đã khớp, không job dịch", async () => {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: NOW });
    await harness("POST", "/github/users", { logins: ["fake-user"] });
    expect(await (await call("GET", "/api/unread", { cookie: admin })).json()).toMatchObject({ github: { state: "matched" } });
    await harness("POST", "/github/issues", [seed("I_M", 30)]);
    await harness("POST", "/poll"); // BASELINE: I_M chỉ có mốc
    await harness("POST", "/clock", { now: NOW_1 });
    await harness("POST", "/github/issues", [seed("I_M", 30, { assignees: ["fake-user"] })]);
    await harness("POST", "/poll");
    const view = (await (await call("GET", "/api/unread", { cookie: admin })).json()) as { count: number; items: Array<{ id: string; titleSource: string; at: string }> };
    expect(view.count).toBe(1);
    expect(view.items[0]).toMatchObject({ id: "I_M", titleSource: "課題I_M", at: "2026-12-01T03:01:00.000Z" });
    expect(await (await harness("POST", "/translate")).json()).toMatchObject({ ok: 0 });
  });
});

describe("109 AC-4 HTTP: mục chuông có lý do liên quan khi đã khớp", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const cmt = (nodeId: string, body: string, author: string) => ({ nodeId, author, body, createdAt: "2026-12-01T02:40:00Z", updatedAt: "2026-12-01T02:40:00Z" });
  const seed = (nodeId: string, number: number, over: Record<string, unknown> = {}) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `課題${nodeId}`, body: `本文${nodeId}`, assignees: [], updatedAt: "2026-12-01T02:00:00Z", comments: [], ...over,
  });
  type UnreadBody = { count: number; items: Array<{ id: string; reasons: string[] | null }>; github: unknown };

  it("fake-user khớp → reasons theo id; member DN chưa khớp → reasons null; các trường khác không đổi", async () => {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: "2026-12-01T03:00:00Z" });
    await harness("POST", "/identity/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "member" });
    await harness("PUT", "/identity/access", { username: "dong-nghiep", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    const { token: dn } = (await (await harness("POST", "/identity/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    await harness("POST", "/github/users", { logins: ["fake-user"] });
    await harness("POST", "/clock", { now: "2026-12-01T03:01:00Z" });
    await harness("POST", "/github/issues", []);
    await harness("POST", "/poll");
    await harness("POST", "/github/issues", [
      seed("I_A", 12, { assignees: ["Fake-User"] }),
      seed("I_B", 13),
      seed("I_C", 14, { comments: [cmt("C_C1", "@fake-user 確認お願いします", "dong-nghiep")] }),
      seed("I_D", 15, { comments: [cmt("C_D1", "対応します。", "fake-user")] }),
      seed("I_F", 16, { assignees: ["fake-user"], comments: [cmt("C_F1", "@fake-user レビューお願いします", "dong-nghiep")] }),
    ]);
    await harness("POST", "/poll");
    await harness("POST", "/translate");

    const res = await call("GET", "/api/unread", { cookie: admin });
    expect(res.status).toBe(200);
    const mine = (await res.json()) as UnreadBody;
    expect(mine.github).toEqual({ state: "matched", login: "fake-user" });
    expect(mine.count).toBe(4);
    expect(Object.fromEntries(mine.items.map((i) => [i.id, i.reasons]))).toEqual({
      I_A: ["assigned"],
      I_C: ["mentioned"],
      I_D: ["commented"],
      I_F: ["assigned", "mentioned"],
    });
    expect(Object.keys(mine.items[0] ?? {}).sort()).toEqual(["at", "id", "number", "projectTitle", "reasons", "repo", "titleSource", "titleTranslation"]);

    const theirs = (await (await call("GET", "/api/unread", { cookie: dn })).json()) as UnreadBody;
    expect(theirs.github).toMatchObject({ state: "unmatched" });
    expect(theirs.count).toBe(5);
    expect(theirs.items.map((i) => i.reasons)).toEqual([null, null, null, null, null]);
  });
});

describe("106 AC-7 HTTP PUT /api/issues/:id/interest + interest của GET /api/issues/:id", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const seed = (nodeId: string, number: number, over: Record<string, unknown> = {}) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `課題${nodeId}`, body: `本文${nodeId}`, assignees: [], updatedAt: "2026-12-01T02:00:00Z", comments: [], ...over,
  });
  const member = async (username: string, projects: string[]) => {
    await harness("POST", "/identity/accounts", { username, password: `mat-khau-${username}-1`, role: "member" });
    await harness("PUT", "/identity/access", { username, tools: [{ tool: "translator", projects }] });
    return ((await (await harness("POST", "/identity/sessions", { username })).json()) as { token: string }).token;
  };
  const interestRows = () => deps.storage.raw.prepare("SELECT viewer_id, issue_id, state FROM issue_interest ORDER BY viewer_id").all();

  async function setup() {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: "2026-12-01T03:00:00Z" });
    const dn = await member("dong-nghiep", ["org:fake/1"]);
    const other = await member("nguoi-khac", ["org:fake/9"]);
    await harness("POST", "/github/users", { logins: ["fake-user", "dn-github"] });
    expect((await call("PUT", "/api/account/github-login", { cookie: dn, body: { login: "dn-github" } })).status).toBe(200);
    await harness("POST", "/clock", { now: "2026-12-01T03:01:00Z" });
    await harness("POST", "/github/issues", []);
    await harness("POST", "/poll");
    await harness("POST", "/github/issues", [seed("I_A", 12, { assignees: ["fake-user"] }), seed("I_B", 13)]);
    await harness("POST", "/poll");
    await harness("POST", "/translate");
    return { admin, dn, other };
  }

  it("fake-user Quan tâm I_B → 200 interest on/[interested]; GET trang issue và chuông có cùng thông tin; Bỏ quan tâm → off", async () => {
    const { admin } = await setup();
    expect(((await (await call("GET", "/api/issues/I_B", { cookie: admin })).json()) as { interest: unknown }).interest).toEqual({ on: false, reasons: [] });
    expect(((await (await call("GET", "/api/issues/I_A", { cookie: admin })).json()) as { interest: unknown }).interest).toEqual({ on: false, reasons: ["assigned"] });

    const put = await call("PUT", "/api/issues/I_B/interest", { cookie: admin, body: { interested: true } });
    expect([put.status, await put.json()]).toEqual([200, { interest: { on: true, reasons: ["interested"] } }]);
    expect(((await (await call("GET", "/api/issues/I_B", { cookie: admin })).json()) as { interest: unknown }).interest).toEqual({ on: true, reasons: ["interested"] });
    const bell = (await (await call("GET", "/api/unread", { cookie: admin })).json()) as { items: Array<{ id: string; reasons: string[] | null }> };
    expect(bell.items.find((i) => i.id === "I_B")?.reasons).toEqual(["interested"]);

    const off = await call("PUT", "/api/issues/I_B/interest", { cookie: admin, body: { interested: false } });
    expect([off.status, await off.json()]).toEqual([200, { interest: { on: false, reasons: [] } }]);
    expect(((await (await call("GET", "/api/unread", { cookie: admin })).json()) as { items: Array<{ id: string }> }).items.map((i) => i.id)).not.toContain("I_B");
  });

  it("member DN (self, không 403) trong phạm vi → 200; ngoài phạm vi / không có → 404; thân sai → 400; không JSON → 415", async () => {
    const { dn, other } = await setup();
    const ok = await call("PUT", "/api/issues/I_B/interest", { cookie: dn, body: { interested: true } });
    expect([ok.status, await ok.json()]).toEqual([200, { interest: { on: true, reasons: ["interested"] } }]);
    const out = await call("PUT", "/api/issues/I_B/interest", { cookie: other, body: { interested: true } });
    expect([out.status, await out.json()]).toEqual([404, { error: "issue_not_found" }]);
    const missing = await call("PUT", "/api/issues/khong-co/interest", { cookie: dn, body: { interested: true } });
    expect([missing.status, await missing.json()]).toEqual([404, { error: "issue_not_found" }]);
    for (const body of [{}, { interested: "yes" }, { interested: null }, "khong-phai-json"]) {
      const bad = await call("PUT", "/api/issues/I_B/interest", { cookie: dn, body });
      expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    const noJson = await call("PUT", "/api/issues/I_B/interest", { cookie: dn, headers: { "content-type": "text/plain" }, body: "x" });
    expect(noJson.status).toBe(415);
    expect(interestRows()).toEqual([{ viewer_id: "user:2", issue_id: "I_B", state: "on" }]);
  });

  it("người chưa khớp → 200 { interest: null }, bản ghi vẫn lưu; GET trang issue interest null", async () => {
    const { other } = await setup();
    await harness("PUT", "/identity/access", { username: "nguoi-khac", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    const put = await call("PUT", "/api/issues/I_A/interest", { cookie: other, body: { interested: true } });
    expect([put.status, await put.json()]).toEqual([200, { interest: null }]);
    expect(interestRows()).toEqual([{ viewer_id: "user:3", issue_id: "I_A", state: "on" }]);
    expect(((await (await call("GET", "/api/issues/I_A", { cookie: other })).json()) as { interest: unknown }).interest).toBeNull();
  });
});

describe("111 AC-5 HTTP PUT /api/issues/:id/inbox-pin + pinned của GET /api/issues", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const seed = (nodeId: string, number: number, over: Record<string, unknown> = {}) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `課題${nodeId}`, body: `本文${nodeId}`, assignees: [], updatedAt: "2026-12-01T02:00:00Z", comments: [], ...over,
  });
  const member = async (username: string, projects: string[]) => {
    await harness("POST", "/identity/accounts", { username, password: `mat-khau-${username}-1`, role: "member" });
    await harness("PUT", "/identity/access", { username, tools: [{ tool: "translator", projects }] });
    return ((await (await harness("POST", "/identity/sessions", { username })).json()) as { token: string }).token;
  };
  const pinRows = () => deps.storage.raw.prepare("SELECT viewer_id, issue_id FROM issue_inbox_pin ORDER BY viewer_id, issue_id").all();
  const interestRows = () => deps.storage.raw.prepare("SELECT viewer_id, issue_id, state FROM issue_interest ORDER BY viewer_id").all();
  const lookups = async () => ((await (await harness("GET", "/github/user-lookups")).json()) as { lookups: number }).lookups;
  interface ListBody { issues: Array<{ id: string; pinned: boolean }>; pinned: Array<{ id: string; pinned: boolean }>; total: number }

  async function setup() {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: "2026-12-01T03:00:00Z" });
    const dn = await member("dong-nghiep", ["org:fake/1"]);
    const other = await member("nguoi-khac", ["org:fake/9"]);
    await harness("POST", "/github/users", { logins: ["fake-user"] });
    await harness("POST", "/github/issues", []);
    await harness("POST", "/poll");
    await harness("POST", "/github/issues", [seed("I_A", 12, { updatedAt: "2026-12-01T02:50:00Z" }), seed("I_B", 13)]);
    await harness("POST", "/poll");
    await harness("POST", "/translate");
    return { admin, dn, other };
  }

  it("ghim → 200 { pinned: true }, bỏ ghim → 200 { pinned: false }; không tra GitHub identity; ghim mới ghi Quan tâm tay on", async () => {
    const { admin } = await setup();
    const before = await lookups();
    const on = await call("PUT", "/api/issues/I_B/inbox-pin", { cookie: admin, body: { pinned: true } });
    expect([on.status, await on.json()]).toEqual([200, { pinned: true }]);
    expect(pinRows()).toEqual([{ viewer_id: "user:1", issue_id: "I_B" }]);
    expect(interestRows()).toEqual([{ viewer_id: "user:1", issue_id: "I_B", state: "on" }]);
    const off = await call("PUT", "/api/issues/I_B/inbox-pin", { cookie: admin, body: { pinned: false } });
    expect([off.status, await off.json()]).toEqual([200, { pinned: false }]);
    expect(pinRows()).toEqual([]);
    expect(interestRows()).toEqual([{ viewer_id: "user:1", issue_id: "I_B", state: "on" }]);
    expect(await lookups()).toBe(before);
  });

  it("member DN (self, không 403) → 200; ngoài phạm vi / không có → 404; thân thiếu / sai kiểu / thừa trường → 400; không JSON → 415", async () => {
    const { dn, other } = await setup();
    const ok = await call("PUT", "/api/issues/I_A/inbox-pin", { cookie: dn, body: { pinned: true } });
    expect([ok.status, await ok.json()]).toEqual([200, { pinned: true }]);
    const out = await call("PUT", "/api/issues/I_A/inbox-pin", { cookie: other, body: { pinned: true } });
    expect([out.status, await out.json()]).toEqual([404, { error: "issue_not_found" }]);
    const missing = await call("PUT", "/api/issues/khong-co/inbox-pin", { cookie: dn, body: { pinned: false } });
    expect([missing.status, await missing.json()]).toEqual([404, { error: "issue_not_found" }]);
    for (const body of [{}, { pinned: "yes" }, { pinned: null }, { pinned: true, viewer: "user:1" }, "khong-phai-json"]) {
      const bad = await call("PUT", "/api/issues/I_A/inbox-pin", { cookie: dn, body });
      expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    const noJson = await call("PUT", "/api/issues/I_A/inbox-pin", { cookie: dn, headers: { "content-type": "text/plain" }, body: "x" });
    expect(noJson.status).toBe(415);
    expect(pinRows()).toEqual([{ viewer_id: "user:2", issue_id: "I_A" }]);
  });

  it("GET /api/issues trả pinned[] và issues[].pinned theo người xem", async () => {
    const { admin, dn } = await setup();
    await call("PUT", "/api/issues/I_B/inbox-pin", { cookie: dn, body: { pinned: true } });
    const list = async (cookie: string, path = "/api/issues") => (await (await call("GET", path, { cookie })).json()) as ListBody;
    const mine = await list(dn);
    expect([mine.pinned.map((r) => [r.id, r.pinned]), mine.issues.map((r) => [r.id, r.pinned]), mine.total]).toEqual([[["I_B", true]], [["I_A", false]], 1]);
    const searched = await list(dn, "/api/issues?q=%E8%AA%B2%E9%A1%8C");
    expect([searched.pinned, searched.issues.map((r) => [r.id, r.pinned])]).toEqual([[], [["I_A", false], ["I_B", true]]]);
    const theirs = await list(admin, "/api/issues?view=all");
    expect([theirs.pinned, theirs.issues.map((r) => r.id)]).toEqual([[], ["I_A", "I_B"]]);
  });
});

describe("107 AC-3 HTTP GET /api/issues theo tab", () => {
  const harness = (method: string, path: string, body?: unknown) =>
    app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const seed = (nodeId: string, number: number, over: Record<string, unknown> = {}) => ({
    nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `課題${nodeId}`, body: `本文${nodeId}`, assignees: [], updatedAt: "2026-12-01T02:00:00Z", comments: [], ...over,
  });
  interface ListBody { issues: Array<{ id: string }>; filter: { view: string }; relevantTab: boolean }
  const list = async (path: string, cookie: string) => {
    const res = await call("GET", path, { cookie });
    expect(res.status, path).toBe(200);
    const body = (await res.json()) as ListBody;
    return { ids: body.issues.map((r) => r.id), view: body.filter.view, relevantTab: body.relevantTab };
  };

  async function setup(matched: string[]) {
    deps = buildDeps("fake");
    app = createApp(deps);
    const { DEFAULT_SESSION_TOKEN: admin } = await import("../../test-harness/identity.ts");
    await harness("POST", "/clock", { now: "2026-12-01T03:00:00Z" });
    await harness("POST", "/identity/accounts", { username: "dong-nghiep", password: "mat-khau-dong-nghiep-1", role: "member" });
    await harness("PUT", "/identity/access", { username: "dong-nghiep", tools: [{ tool: "translator", projects: ["org:fake/1"] }] });
    const { token: dn } = (await (await harness("POST", "/identity/sessions", { username: "dong-nghiep" })).json()) as { token: string };
    await harness("POST", "/github/users", { logins: matched });
    if (matched.includes("dn-github")) expect((await call("PUT", "/api/account/github-login", { cookie: dn, body: { login: "dn-github" } })).status).toBe(200);
    await harness("POST", "/clock", { now: "2026-12-01T03:01:00Z" });
    await harness("POST", "/github/issues", []);
    await harness("POST", "/poll");
    await harness("POST", "/github/issues", [seed("I_A", 12, { assignees: ["fake-user"], updatedAt: "2026-12-01T02:50:00Z" }), seed("I_B", 13), seed("I_D", 15, { assignees: ["dn-github"], updatedAt: "2026-12-01T01:00:00Z" })]);
    await harness("POST", "/poll");
    await harness("POST", "/translate");
    return { admin, dn };
  }

  it("đã khớp: mặc định và ?view=relevant chỉ dòng liên quan; ?view=all mọi dòng; ?view=mine → 400", async () => {
    const { admin } = await setup(["fake-user"]);
    expect(await list("/api/issues", admin)).toEqual({ ids: ["I_A"], view: "relevant", relevantTab: true });
    expect(await list("/api/issues?view=relevant", admin)).toEqual({ ids: ["I_A"], view: "relevant", relevantTab: true });
    expect(await list("/api/issues?view=all", admin)).toEqual({ ids: ["I_A", "I_B", "I_D"], view: "all", relevantTab: true });
    const bad = await call("GET", "/api/issues?view=mine", { cookie: admin });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
  });

  it("chưa khớp hoặc tra GitHub identity lỗi: 200, view nào cũng mọi dòng, filter.view all, relevantTab false", async () => {
    const { admin } = await setup([]);
    for (const q of ["", "?view=relevant", "?view=all"]) expect(await list(`/api/issues${q}`, admin)).toEqual({ ids: ["I_A", "I_B", "I_D"], view: "all", relevantTab: false });
    await setup(["fake-user"]);
    const { DEFAULT_SESSION_TOKEN: admin2 } = await import("../../test-harness/identity.ts");
    const spy = vi.spyOn(deps.identity.getGitHubLogin, "identityOf").mockRejectedValue(new Error("tra lỗi"));
    try {
      for (const q of ["", "?view=relevant", "?view=all"]) expect(await list(`/api/issues${q}`, admin2)).toEqual({ ids: ["I_A", "I_B", "I_D"], view: "all", relevantTab: false });
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("member đã khớp (phạm vi một board) chỉ thấy dòng liên quan trong phạm vi; access vẫn read", async () => {
    const { dn, admin } = await setup(["fake-user", "dn-github"]);
    expect(await list("/api/issues", dn)).toEqual({ ids: ["I_D"], view: "relevant", relevantTab: true });
    expect(await list("/api/issues?view=all", dn)).toEqual({ ids: ["I_A", "I_B", "I_D"], view: "all", relevantTab: true });
    expect(await list("/api/issues", admin)).toEqual({ ids: ["I_A"], view: "relevant", relevantTab: true });
  });
});
