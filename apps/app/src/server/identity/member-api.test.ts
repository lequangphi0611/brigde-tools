import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const T0 = "2026-12-10T01:00:00.000Z";
const PASSWORD = "member-pass-123";

let deps: Deps;
let lines: string[];
let app: ReturnType<typeof createApp>;

const cookieOf = (token: string) => `${deps.identity.cookieName}=${token}`;
const call = (method: string, path: string, opts: { body?: unknown; cookie?: string | null; headers?: Record<string, string> } = {}) =>
  app.request(path, {
    method,
    headers: { ...(method === "GET" ? {} : JSON_HEADERS), ...(opts.cookie === null ? {} : { cookie: opts.cookie ?? cookieOf(DEFAULT_SESSION_TOKEN) }), ...opts.headers },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
const json = async (res: Response) => (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function harnessPost(path: string, body: unknown, method = "POST") {
  const res = await app.request(`/__test__/identity/${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
  return (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function member(username: string, role: "admin" | "member" = "member"): Promise<number> {
  const r = await harnessPost("accounts", { username, password: PASSWORD, role });
  return r.id as number;
}
const grant = (username: string) => harnessPost("access", { username, tools: [{ tool: "translator", projects: ["org:fake/1"] }] }, "PUT");
const sessionOf = async (username: string) => cookieOf(((await harnessPost("sessions", { username })) as { token: string }).token);

beforeEach(() => {
  deps = buildDeps("fake");
  deps.harness!.clock.set(T0);
  lines = [];
  app = createApp({ ...deps, members: { ...deps.members, log: (l) => lines.push(l) }, identity: { ...deps.identity, log: (l) => lines.push(l) } });
});

describe("033 AC-9 API Thành viên", () => {
  it("GET trả danh sách MemberDto, không hash", async () => {
    const m = await member("Octo-Cat");
    await grant("Octo-Cat");
    const res = await call("GET", "/api/admin/members");
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.members.map((x: { username: string }) => x.username)).toEqual(["fake-user", "Octo-Cat"]);
    expect(body.members[0]).toMatchObject({ role: "admin", isSelf: true, access: { kind: "full" }, source: null, status: "active", lockedAt: null });
    expect(body.members[1]).toMatchObject({
      id: m, role: "member", isSelf: false, status: "active", activeSessions: 0, lastLoginAt: null,
      access: { kind: "granted", tools: [{ tool: "translator", projects: [{ id: "org:fake/1", title: null, ref: "fake/1", tracked: true }] }] },
    });
    expect(JSON.stringify(body)).not.toMatch(/scrypt|passwordHash|password_hash/);
  });

  it("PUT access, lock, unlock, reset-password, username trả 200 { member } với trạng thái mới", async () => {
    const m = await member("Octo-Cat");
    await grant("Octo-Cat");
    const base = `/api/admin/members/${m}`;
    let res = await call("PUT", `${base}/access`, { body: { tools: [{ tool: "translator", projects: ["org:fake/2"] }] } });
    expect([res.status, (await json(res)).member.access.tools[0].projects[0].id]).toEqual([200, "org:fake/2"]);
    res = await call("PUT", `${base}/access`, { body: { tools: [] } });
    expect((await json(res)).member.access).toEqual({ kind: "granted", tools: [] });

    await sessionOf("Octo-Cat");
    res = await call("POST", `${base}/lock`, { body: {} });
    expect((await json(res)).member).toMatchObject({ status: "locked", lockedAt: T0, activeSessions: 0 });
    res = await call("POST", `${base}/unlock`, { body: {} });
    expect((await json(res)).member).toMatchObject({ status: "active", lockedAt: null });

    res = await call("POST", `${base}/reset-password`, { body: {} });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const reset = await json(res);
    expect(reset.temporaryPassword).toMatch(/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/);
    expect(reset.member).toMatchObject({ status: "password_change_required", mustChangePassword: true });

    res = await call("PUT", `${base}/username`, { body: { username: "octo-dog" } });
    expect((await json(res)).member.username).toBe("octo-dog");
  });

  it("id không phải số hoặc không tồn tại → 404; thân lạ → 400; thiếu content-type → 415", async () => {
    const m = await member("Octo-Cat");
    for (const [method, suffix, body] of [["PUT", "access", { tools: [] }], ["POST", "lock", {}], ["POST", "unlock", {}], ["POST", "reset-password", {}], ["PUT", "username", { username: "x1" }]] as const) {
      for (const id of ["abc", "0", "-1", "999"]) {
        const res = await call(method, `/api/admin/members/${id}/${suffix}`, { body });
        expect([id, res.status, await res.json()]).toEqual([id, 404, { error: "member_not_found" }]);
      }
      const noType = await app.request(`/api/admin/members/${m}/${suffix}`, { method, headers: { cookie: cookieOf(DEFAULT_SESSION_TOKEN) }, body: JSON.stringify(body) });
      expect(noType.status).toBe(415);
    }
    for (const [method, suffix, body] of [["PUT", "access", { tools: [], role: "admin" }], ["POST", "lock", { role: "admin" }], ["PUT", "username", { username: "x1", role: "admin" }], ["PUT", "access", { tools: [{ tool: "translator", role: "admin" }] }]] as const) {
      const res = await call(method, `/api/admin/members/${m}/${suffix}`, { body });
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    const bad = await call("PUT", `/api/admin/members/${m}/access`, { body: { tools: [{ tool: "admin" }] } });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "tool_not_grantable" }]);
  });

  it("chính mình → 409 cannot_target_self; admin khác → 409 target_is_admin; username trùng 409; sai định dạng 400", async () => {
    const m = await member("Octo-Cat");
    await member("other-user");
    const b = await member("admin-b", "admin");
    const self = (await json(await call("GET", "/api/admin/members"))).members[0].id;
    for (const [method, suffix, body] of [["PUT", "access", { tools: [] }], ["POST", "lock", {}], ["POST", "unlock", {}], ["POST", "reset-password", {}]] as const) {
      let res = await call(method, `/api/admin/members/${self}/${suffix}`, { body });
      expect([res.status, await res.json()]).toEqual([409, { error: "cannot_target_self" }]);
      if (suffix !== "access") continue;
      res = await call(method, `/api/admin/members/${b}/${suffix}`, { body });
      expect([res.status, await res.json()]).toEqual([409, { error: "target_is_admin" }]);
    }
    expect((await call("PUT", `/api/admin/members/${self}/username`, { body: { username: "fake-admin" } })).status).toBe(200);
    expect((await call("PUT", `/api/admin/members/${b}/username`, { body: { username: "b2" } })).status).toBe(200);
    let res = await call("PUT", `/api/admin/members/${m}/username`, { body: { username: "Other-User" } });
    expect([res.status, await res.json()]).toEqual([409, { error: "username_taken" }]);
    res = await call("PUT", `/api/admin/members/${m}/username`, { body: { username: "-bad" } });
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid_username" }]);
  });

  it("member (có hay không có tool) → 403 forbidden; không phiên → 401", async () => {
    const m = await member("Octo-Cat");
    await member("Plain");
    await grant("Octo-Cat");
    for (const who of ["Octo-Cat", "Plain"]) {
      const cookie = await sessionOf(who);
      for (const [method, path, body] of [
        ["GET", "/api/admin/members", undefined],
        ["PUT", `/api/admin/members/${m}/access`, { tools: [] }],
        ["POST", `/api/admin/members/${m}/lock`, {}],
        ["POST", `/api/admin/members/${m}/unlock`, {}],
        ["POST", `/api/admin/members/${m}/reset-password`, {}],
        ["PUT", `/api/admin/members/${m}/username`, { username: "x1" }],
      ] as const) {
        const res = await call(method, path, { cookie, ...(body !== undefined ? { body } : {}) });
        expect([who, method, path, res.status, await res.json()]).toEqual([who, method, path, 403, { error: "forbidden" }]);
        const anon = await call(method, path, { cookie: null, ...(body !== undefined ? { body } : {}) });
        expect(anon.status).toBe(401);
      }
    }
  });

  it("POST /api/session của member đã khoá: đúng mật khẩu → 403 account_locked, sai → 401 invalid_credentials", async () => {
    const m = await member("Octo-Cat");
    await call("POST", `/api/admin/members/${m}/lock`, { body: {} });
    const login = (password: string) => call("POST", "/api/session", { cookie: null, body: { username: "Octo-Cat", password } });
    let res = await login(PASSWORD);
    expect([res.status, await res.json()]).toEqual([403, { error: "account_locked" }]);
    expect(res.headers.get("set-cookie")).toBeNull();
    res = await login("sai-mat-khau-1");
    expect([res.status, await res.json()]).toEqual([401, { error: "invalid_credentials" }]);
  });
});

describe("033 AC-10 dòng [auth] của thao tác quản trị", () => {
  it("mỗi thay đổi một dòng; không đổi / bị từ chối không in; không lộ username, mật khẩu tạm, project", async () => {
    const m = await member("Octo-Cat");
    const base = `/api/admin/members/${m}`;
    const self = (await json(await call("GET", "/api/admin/members"))).members[0].id;
    lines.length = 0;
    await call("PUT", `${base}/access`, { body: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } });
    await call("POST", `${base}/lock`, { body: {} });
    await call("POST", `${base}/lock`, { body: {} }); // không đổi
    await call("POST", `${base}/unlock`, { body: {} });
    await call("POST", `${base}/unlock`, { body: {} }); // không đổi
    const reset = await json(await call("POST", `${base}/reset-password`, { body: {} }));
    await call("PUT", `${base}/username`, { body: { username: "octo-dog" } });
    await call("PUT", `${base}/username`, { body: { username: "octo-dog" } }); // không đổi
    await call("POST", `/api/admin/members/${self}/lock`, { body: {} }); // bị từ chối
    await call("PUT", `${base}/username`, { body: { username: "fake-user" } }); // username_taken
    await call("POST", "/api/session", { cookie: null, body: { username: "octo-dog", password: "sai-mat-khau-1" } });
    expect(lines.slice(0, 5)).toEqual([
      `[auth] MEMBER_ACCESS_SET user=${m} by=${self} tools=translator projects=1`,
      `[auth] ACCOUNT_LOCKED user=${m} by=${self} revoked=0`,
      `[auth] ACCOUNT_UNLOCKED user=${m} by=${self}`,
      `[auth] PASSWORD_RESET user=${m} by=${self} revoked=0`,
      `[auth] USERNAME_CHANGED user=${m} by=${self}`,
    ]);
    expect(lines).toHaveLength(6);
    expect(lines[5]).toMatch(/^\[auth\] LOGIN_FAIL reason=invalid_credentials from=\S+$/);
    const all = lines.join("\n");
    for (const secret of ["Octo-Cat", "octo-dog", reset.temporaryPassword, "org:fake", "scrypt$", PASSWORD]) expect(all).not.toContain(secret);
  });

  it("đăng nhập tài khoản đã khoá in LOGIN_FAIL reason=account_locked", async () => {
    const m = await member("Octo-Cat");
    await call("POST", `/api/admin/members/${m}/lock`, { body: {} });
    lines.length = 0;
    await call("POST", "/api/session", { cookie: null, body: { username: "Octo-Cat", password: PASSWORD } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[auth\] LOGIN_FAIL reason=account_locked from=\S+$/);
  });
});

describe("062 AC-9 API đổi vai trò", () => {
  const role = (id: number | string, body: unknown, cookie?: string) => call("PUT", `/api/admin/members/${id}/role`, { body, ...(cookie ? { cookie } : {}) });

  it("nâng member → admin/full; hạ admin → member/không tool", async () => {
    const m = await member("Octo-Cat");
    await grant("Octo-Cat");
    const b = await member("boss-two", "admin");
    let res = await role(m, { role: "admin" });
    expect(res.status).toBe(200);
    expect((await json(res)).member).toMatchObject({ id: m, role: "admin", access: { kind: "full" } });
    res = await role(b, { role: "member" });
    expect(res.status).toBe(200);
    expect((await json(res)).member).toMatchObject({ id: b, role: "member", access: { kind: "granted", tools: [] } });
  });

  it("đầu vào sai → 400; :id sai / không có → 404; chính mình → 409", async () => {
    const m = await member("Octo-Cat");
    for (const body of [{ role: "owner" }, { role: "admin", x: 1 }, {}]) {
      const res = await role(m, body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    const bad = await app.request(`/api/admin/members/${m}/role`, { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookieOf(DEFAULT_SESSION_TOKEN) }, body: "{khong json" });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
    for (const id of ["abc", "999"]) {
      const res = await role(id, { role: "admin" });
      expect([res.status, await res.json()]).toEqual([404, { error: "member_not_found" }]);
    }
    const self = (await json(await call("GET", "/api/admin/members"))).members[0].id;
    const res = await role(self, { role: "member" });
    expect([res.status, await res.json()]).toEqual([409, { error: "cannot_target_self" }]);
  });

  it("last_admin → 409; actor_not_admin → 403 forbidden (mọi route ghi)", async () => {
    const m = await member("Octo-Cat");
    for (const [error, status, expected] of [["last_admin", 409, "last_admin"], ["actor_not_admin", 403, "forbidden"]] as const) {
      const stub = { ...deps.members, changeRole: { change: () => ({ ok: false, error }) } } as unknown as Deps["members"];
      const stubbed = createApp({ ...deps, members: stub });
      const res = await stubbed.request(`/api/admin/members/${m}/role`, { method: "PUT", headers: { ...JSON_HEADERS, cookie: cookieOf(DEFAULT_SESSION_TOKEN) }, body: JSON.stringify({ role: "admin" }) });
      expect([res.status, await res.json()]).toEqual([status, { error: expected }]);
    }
    const lockStub = { ...deps.members, lockAccount: { lock: () => ({ ok: false, error: "last_admin" }) } } as unknown as Deps["members"];
    const res = await createApp({ ...deps, members: lockStub }).request(`/api/admin/members/${m}/lock`, { method: "POST", headers: { ...JSON_HEADERS, cookie: cookieOf(DEFAULT_SESSION_TOKEN) }, body: "{}" });
    expect([res.status, await res.json()]).toEqual([409, { error: "last_admin" }]);
    expect(lines).toEqual([]);
  });

  it("actor_not_admin → 403 forbidden ở mọi route ghi; không in log", async () => {
    const m = await member("Octo-Cat");
    lines.length = 0;
    const deny = { ok: false, error: "actor_not_admin" };
    const stub = {
      ...deps.members,
      setMemberAccess: { set: () => deny },
      lockAccount: { lock: () => deny },
      unlockAccount: { unlock: () => deny },
      resetMemberPassword: { reset: async () => deny },
      changeUsername: { change: () => deny },
      changeRole: { change: () => deny },
    } as unknown as Deps["members"];
    const stubbed = createApp({ ...deps, members: stub });
    const hit = (method: string, path: string, body: unknown) => stubbed.request(`/api/admin/members/${m}/${path}`, { method, headers: { ...JSON_HEADERS, cookie: cookieOf(DEFAULT_SESSION_TOKEN) }, body: JSON.stringify(body) });
    for (const [method, path, body] of [["PUT", "access", { tools: [] }], ["POST", "lock", {}], ["POST", "unlock", {}], ["POST", "reset-password", {}], ["PUT", "username", { username: "new-name" }], ["PUT", "role", { role: "admin" }]] as const) {
      const res = await hit(method, path, body);
      expect([path, res.status, await res.json()]).toEqual([path, 403, { error: "forbidden" }]);
    }
    expect(lines).toEqual([]);
  });

  it("khoá, đặt lại mật khẩu admin khác → 200; sửa quyền admin khác → 409 target_is_admin", async () => {
    const b = await member("boss-two", "admin");
    expect((await call("POST", `/api/admin/members/${b}/lock`, { body: {} })).status).toBe(200);
    expect((await call("POST", `/api/admin/members/${b}/reset-password`, { body: {} })).status).toBe(200);
    const res = await call("PUT", `/api/admin/members/${b}/access`, { body: { tools: [] } });
    expect([res.status, await res.json()]).toEqual([409, { error: "target_is_admin" }]);
  });

  it("member gọi → 403 forbidden ở cổng; role không đổi", async () => {
    const m = await member("Octo-Cat");
    const res = await role(m, { role: "admin" }, await sessionOf("Octo-Cat"));
    expect([res.status, await res.json()]).toEqual([403, { error: "forbidden" }]);
    expect((await json(await call("GET", "/api/admin/members"))).members.find((x: { id: number }) => x.id === m).role).toBe("member");
  });
});

describe("062 AC-10 log ROLE_CHANGED", () => {
  it("chỉ khi đổi; không in khi no-op hoặc bị từ chối", async () => {
    const m = await member("Octo-Cat");
    const b = await member("boss-two", "admin");
    const self = (await json(await call("GET", "/api/admin/members"))).members[0].id;
    lines.length = 0;
    const put = (id: number, r: string) => call("PUT", `/api/admin/members/${id}/role`, { body: { role: r } });
    await put(m, "admin");
    await put(m, "admin"); // không đổi
    await put(b, "member");
    await put(self, "member"); // cannot_target_self
    await call("POST", `/api/admin/members/${b}/lock`, { body: {} });
    await call("POST", `/api/admin/members/${b}/reset-password`, { body: {} });
    expect(lines).toEqual([
      `[auth] ROLE_CHANGED user=${m} by=${self} from=member to=admin`,
      `[auth] ROLE_CHANGED user=${b} by=${self} from=admin to=member`,
      `[auth] ACCOUNT_LOCKED user=${b} by=${self} revoked=0`,
      expect.stringMatching(new RegExp(`^\\[auth\\] PASSWORD_RESET user=${b} by=${self} revoked=0$`)),
    ]);
    for (const secret of ["Octo-Cat", "boss-two", PASSWORD, "scrypt$"]) expect(lines.join("\n")).not.toContain(secret);
  });
});

describe("131 API cấp thêm quyền", () => {
  it("cộng thêm cho member, bỏ qua admin và tài khoản đang khoá; log mỗi người được thêm", async () => {
    const m = await member("Octo-Cat");
    const n = await member("other-user");
    const k = await member("Khoa-K");
    await grant("other-user");
    await call("POST", `/api/admin/members/${k}/lock`, { body: {} });
    const self = (await json(await call("GET", "/api/admin/members"))).members[0].id as number;
    lines.length = 0;
    const res = await call("POST", "/api/admin/members/grants", { body: { tool: "translator", projects: ["org:fake/1"], userIds: [m, n, k, self] } });
    expect(res.status).toBe(200);
    expect((await json(res)).results).toEqual([
      { userId: m, outcome: "granted" },
      { userId: n, outcome: "unchanged" },
      { userId: k, outcome: "skipped_locked" },
      { userId: self, outcome: "skipped_admin" },
    ]);
    expect(lines).toEqual([`[auth] MEMBER_ACCESS_ADDED user=${m} by=${self} tool=translator projects=1`]);
    const list = (await json(await call("GET", "/api/admin/members"))).members as Array<{ id: number; access: { tools?: Array<{ tool: string }> } }>;
    expect(list.find((x) => x.id === m)!.access.tools!.map((t) => t.tool)).toEqual(["translator"]);
    expect(list.find((x) => x.id === k)!.access.tools).toEqual([]);
  });

  it("đầu vào sai → 400 với mã; không ghi", async () => {
    const m = await member("Octo-Cat");
    const cases: Array<[unknown, string]> = [
      [{ tool: "translator", userIds: [m] }, "projects_required"],
      [{ tool: "translator", projects: ["org:fake/9"], userIds: [m] }, "project_not_found"],
      [{ tool: "worklog-assistant", projects: ["org:fake/1"], userIds: [m] }, "projects_not_allowed"],
      [{ tool: "admin", userIds: [m] }, "tool_not_grantable"],
      [{ tool: "worklog-assistant", userIds: [] }, "invalid_input"],
      [{ tool: "worklog-assistant", userIds: [0] }, "invalid_input"],
      [{ tool: "worklog-assistant", userIds: [1.5] }, "invalid_input"],
      [{ tool: "worklog-assistant", userIds: Array.from({ length: 201 }, (_, i) => i + 1) }, "invalid_input"],
      [{ tool: "worklog-assistant", userIds: [m], extra: 1 }, "invalid_input"],
    ];
    for (const [body, error] of cases) {
      const res = await call("POST", "/api/admin/members/grants", { body });
      expect([res.status, (await json(res)).error]).toEqual([400, error]);
    }
    const list = (await json(await call("GET", "/api/admin/members"))).members as Array<{ id: number; access: { tools?: unknown[] } }>;
    expect(list.find((x) => x.id === m)!.access.tools).toEqual([]);
  });

  it("AC-4 member → 403 ở cổng; không phiên → 401", async () => {
    const m = await member("Octo-Cat");
    await grant("Octo-Cat");
    const cookie = await sessionOf("Octo-Cat");
    let res = await call("POST", "/api/admin/members/grants", { body: { tool: "worklog-assistant", userIds: [m] }, cookie });
    expect(res.status).toBe(403);
    res = await call("POST", "/api/admin/members/grants", { body: { tool: "worklog-assistant", userIds: [m] }, cookie: null });
    expect(res.status).toBe(401);
  });
});
