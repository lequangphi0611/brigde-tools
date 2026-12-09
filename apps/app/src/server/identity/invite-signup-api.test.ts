import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { createApp } from "../app.ts";

const JSON_HEADERS = { "content-type": "application/json" };
const T0 = "2026-12-10T01:00:00.000Z";
const PASSWORD = "mat-khau-dong-nghiep-1";

let deps: Deps;
let lines: string[];
let from: string;
let app: ReturnType<typeof createApp>;

function rebuild(): void {
  lines = [];
  from = "10.0.0.5";
  app = createApp({ ...deps, inviteSignup: { ...deps.inviteSignup, log: (l) => lines.push(l), clientAddress: () => from } });
}
const cookieName = () => deps.identity.cookieName;
const admin = () => `${cookieName()}=${DEFAULT_SESSION_TOKEN}`;
const call = (method: string, path: string, opts: { body?: unknown; raw?: string; cookie?: string } = {}) =>
  app.request(path, {
    method,
    headers: { ...(method === "GET" ? {} : JSON_HEADERS), ...(opts.cookie ? { cookie: opts.cookie } : {}) },
    ...(opts.raw !== undefined ? { body: opts.raw } : opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
const signup = (token: string, body: unknown = { username: "dong-nghiep", password: PASSWORD }) => call("POST", `/api/invites/${token}/signup`, { body });
const accountCount = () => (deps.storage.raw.prepare("SELECT count(*) n FROM user_account").get() as { n: number }).n;

async function createInvite(days: number | null = 7): Promise<{ id: number; token: string }> {
  const res = await call("POST", "/api/admin/invites", { cookie: admin(), body: { tools: [{ tool: "translator", projects: ["org:fake/1"] }], expiresInDays: days } });
  const { invite } = (await res.json()) as { invite: { id: number; url: string } };
  return { id: invite.id, token: invite.url.split("/invite/")[1]! };
}
const stopInvite = (id: number) => call("POST", `/api/admin/invites/${id}/stop`, { cookie: admin(), body: {} });

beforeEach(() => {
  deps = buildDeps("fake");
  deps.harness!.clock.set(T0);
  rebuild();
});

describe("059 AC-9 GET /api/invites/:token", () => {
  it("200 xem trước, không lộ token/id project/người tạo/hạn; cookie không đổi kết quả", async () => {
    const { token } = await createInvite();
    // Tên project có sau khi poll lấy được.
    deps.harness!.github.seedBoard({ owner: "fake", ownerType: "org", number: 1 }, { title: "Fake Project", issues: [] });
    await deps.harness!.pollCycle.run();
    const res = await call("GET", `/api/invites/${token}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ tools: [{ tool: "translator", projects: [{ title: "Fake Project", ref: "fake/1" }] }] });
    for (const leak of [token, "org:fake/1", "fake-user", "expires"]) expect(text).not.toContain(leak);
    expect(await (await call("GET", `/api/invites/${token}`, { cookie: admin() })).text()).toBe(text);
  });

  it("dừng, hết hạn, không có, sai dạng → 404 cùng một thân; không ghi log", async () => {
    const stopped = await createInvite();
    await stopInvite(stopped.id);
    const expiring = await createInvite(1);
    deps.harness!.clock.set("2026-12-11T01:00:00.000Z");
    const tokens = [stopped.token, expiring.token, "a".repeat(43), "abc", `${"a".repeat(42)}.`];
    const bodies = new Set<string>();
    for (const t of tokens) {
      const res = await call("GET", `/api/invites/${t}`);
      expect(res.status).toBe(404);
      bodies.add(await res.text());
    }
    expect([...bodies]).toEqual(['{"error":"invite_unavailable"}']);
    expect(lines.filter((l) => l.includes("INVITE_SIGNUP"))).toEqual([]);
  });

  it("app chưa có tài khoản → 404 invite_unavailable", async () => {
    deps.storage.raw.exec("DELETE FROM user_session; DELETE FROM user_account");
    const res = await call("GET", `/api/invites/${"a".repeat(43)}`);
    expect([res.status, await res.json()]).toEqual([404, { error: "invite_unavailable" }]);
  });
});

describe("059 AC-10 POST /api/invites/:token/signup", () => {
  it("201, cookie phiên, GET /api/session thấy member và quyền, joinedCount 1", async () => {
    const { token, id } = await createInvite();
    const res = await signup(token);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      user: { username: "dong-nghiep", role: "member", mustChangePassword: false },
      access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] },
    });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const session = await call("GET", "/api/session", { cookie: setCookie.split(";")[0]! });
    expect(await session.json()).toMatchObject({ state: "authenticated", user: { role: "member" }, access: { tools: [{ tool: "translator", projects: ["org:fake/1"] }] } });
    const list = (await (await call("GET", "/api/admin/invites", { cookie: admin() })).json()) as { invites: Array<{ id: number; joinedCount: number }> };
    expect(list.invites.find((i) => i.id === id)?.joinedCount).toBe(1);
  });

  it("thân sai → 400 invalid_input, không tài khoản", async () => {
    const { token } = await createInvite();
    const before = accountCount();
    for (const body of [{ username: "dong-nghiep", password: PASSWORD, role: "admin" }, { username: "dong-nghiep" }]) {
      const res = await signup(token, body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    const bad = await call("POST", `/api/invites/${token}/signup`, { raw: "không phải json" });
    expect([bad.status, await bad.json()]).toEqual([400, { error: "invalid_input" }]);
    expect(accountCount()).toBe(before);
  });

  it("lỗi username / mật khẩu / trùng / link không dùng được", async () => {
    const { token } = await createInvite();
    const err = async (body: unknown) => {
      const res = await signup(token, body);
      return [res.status, await res.json()];
    };
    expect(await err({ username: "-sai-", password: PASSWORD })).toEqual([400, { error: "invalid_username" }]);
    expect(await err({ username: "dong-nghiep", password: "ngan" })).toEqual([400, { error: "password_too_short" }]);
    expect((await signup(token)).status).toBe(201);
    expect(await err({ username: "DONG-NGHIEP", password: PASSWORD })).toEqual([409, { error: "username_taken" }]);
    const stopped = await createInvite();
    await stopInvite(stopped.id);
    const expiring = await createInvite(1);
    deps.harness!.clock.set("2026-12-11T01:00:00.000Z");
    const before = accountCount();
    for (const t of [stopped.token, expiring.token]) {
      const res = await signup(t, { username: "nguoi-khac", password: PASSWORD });
      expect([res.status, await res.json()]).toEqual([404, { error: "invite_unavailable" }]);
    }
    expect(accountCount()).toBe(before);
  });
});

describe("059 AC-11 giới hạn tạo tài khoản", () => {
  it("lần 11 → 429 kèm Retry-After; địa chỉ khác qua; thân sai không tính; reset xoá đếm", async () => {
    const { token } = await createInvite();
    for (let i = 0; i < 3; i++) await signup(token, { username: "x" });
    for (let i = 0; i < 10; i++) await signup(token, { username: `nguoi-${i}`, password: PASSWORD }); // trộn thành công + 201
    const before = accountCount();
    const blocked = await signup(token, { username: "nguoi-moi", password: PASSWORD });
    const body = (await blocked.json()) as { error: string; retryAfterSec: number };
    expect([blocked.status, body.error]).toEqual([429, "too_many_attempts"]);
    expect(blocked.headers.get("retry-after")).toBe(String(body.retryAfterSec));
    expect(accountCount()).toBe(before);
    from = "10.0.0.6";
    expect((await signup(token, { username: "nguoi-moi", password: PASSWORD })).status).toBe(201);
    from = "10.0.0.5";
    deps.inviteSignup.throttle.reset();
    expect((await signup(token, { username: "nguoi-moi-2", password: PASSWORD })).status).toBe(201);
  });
});

describe("059 AC-11 đồng thời", () => {
  it("15 POST hợp lệ song song cùng địa chỉ → đúng 10 không bị 429, tối đa 10 tài khoản", async () => {
    const { token } = await createInvite();
    const before = accountCount();
    const res = await Promise.all(Array.from({ length: 15 }, (_, i) => signup(token, { username: `song-song-${i}`, password: PASSWORD })));
    expect(res.filter((r) => r.status !== 429)).toHaveLength(10);
    expect(res.filter((r) => r.status === 429)).toHaveLength(5);
    expect(accountCount() - before).toBeLessThanOrEqual(10);
  });
});

describe("059 AC-12 log [auth]", () => {
  it("INVITE_SIGNUP thành công và INVITE_SIGNUP_FAIL; không rò token, URL, username, mật khẩu, id project", async () => {
    const ok = await createInvite();
    expect((await signup(ok.token)).status).toBe(201);
    await signup(ok.token, { username: "DONG-NGHIEP", password: PASSWORD });
    const stopped = await createInvite();
    await stopInvite(stopped.id);
    await signup(stopped.token, { username: "nguoi-khac", password: PASSWORD });
    await signup("b".repeat(43), { username: "nguoi-khac", password: PASSWORD });
    await signup(ok.token, { username: "-sai-", password: PASSWORD });
    await call("GET", `/api/invites/${ok.token}`);
    const auth = lines.filter((l) => l.startsWith("[auth] INVITE_SIGNUP"));
    expect(auth).toEqual([
      `[auth] INVITE_SIGNUP user=2 invite=${ok.id} tools=translator projects=1 from=10.0.0.5`,
      `[auth] INVITE_SIGNUP_FAIL reason=username_taken invite=${ok.id} from=10.0.0.5`,
      `[auth] INVITE_SIGNUP_FAIL reason=stopped invite=${stopped.id} from=10.0.0.5`,
      "[auth] INVITE_SIGNUP_FAIL reason=unknown invite=- from=10.0.0.5",
    ]);
    const all = lines.join("\n");
    for (const leak of [ok.token, "/invite/", "dong-nghiep", "nguoi-khac", PASSWORD, "org:fake"]) expect(all.toLowerCase()).not.toContain(leak.toLowerCase());
  });

  it("bị giới hạn → reason=too_many_attempts invite=-", async () => {
    const { token } = await createInvite();
    for (let i = 0; i < 11; i++) await signup(token, { username: `nguoi-${i}`, password: PASSWORD });
    expect(lines.at(-1)).toBe("[auth] INVITE_SIGNUP_FAIL reason=too_many_attempts invite=- from=10.0.0.5");
  });
});
