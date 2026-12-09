import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { FixedTemporaryPasswords } from "../infrastructure/fixed-temporary-passwords.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../infrastructure/scrypt-password-hasher.ts";
import { CryptoSessionTokens } from "../infrastructure/session-tokens.ts";
import { SqliteInviteRepository } from "../infrastructure/sqlite-invite-repository.ts";
import { SqliteSessionRepository } from "../infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccessRepository } from "../infrastructure/sqlite-user-access-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import type { GrantableTool } from "../domain/tool-access.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import { ChangeRole } from "./change-role.ts";
import { ReadUserAccess } from "./read-user-access.ts";
import { ChangeUsername } from "./change-username.ts";
import { ListMembers } from "./list-members.ts";
import { LockAccount, UnlockAccount } from "./lock-account.ts";
import { LogIn } from "./log-in.ts";
import { LoginThrottle } from "./login-throttle.ts";
import { ResetMemberPassword } from "./reset-member-password.ts";
import { ResetPassword } from "./reset-password.ts";
import { ResolveSession } from "./resolve-session.ts";
import { SetMemberAccess } from "./set-member-access.ts";

const T0 = "2026-12-10T01:00:00.000Z";
const TEMP = "abcd-efgh-jkmn-pqrs";
const CATALOG: readonly GrantableTool[] = [{ id: "translator", scope: "project" }];
const MEMBER_PASSWORD = "member-pass-123";

/** Hasher cho phép dừng `verify` giữa chừng để mô phỏng khoá xảy ra giữa lúc so mật khẩu và lúc cấp phiên. */
class GatedHasher implements PasswordHasher {
  gate: Promise<void> | null = null;
  hashGate: Promise<void> | null = null;
  constructor(private readonly inner: PasswordHasher) {}
  async hash(p: string) {
    const h = await this.inner.hash(p);
    if (this.hashGate) await this.hashGate;
    return h;
  }
  async verify(p: string, h: string) {
    const r = await this.inner.verify(p, h);
    if (this.gate) await this.gate;
    return r;
  }
}

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set(T0);
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const invites = new SqliteInviteRepository(db);
  const access = new SqliteUserAccessRepository(db);
  const hasher = new GatedHasher(new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS));
  const tokens = new CryptoSessionTokens();
  const unitOfWork = new SqliteUnitOfWork(db);
  const throttle = new LoginThrottle(clock);
  const temporaryPasswords = new FixedTemporaryPasswords([TEMP]);
  const resetPassword = new ResetPassword({ accounts, sessions, hasher, temporaryPasswords, unitOfWork, clock });
  const projects = { projectsOf: () => [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1" }] };
  return {
    db, clock, accounts, sessions, invites, access, hasher, tokens, throttle, temporaryPasswords, resetPassword,
    lock: new LockAccount({ accounts, sessions, unitOfWork, clock }),
    unlock: new UnlockAccount({ accounts, unitOfWork }),
    resetMember: new ResetMemberPassword({ accounts, resetPassword }),
    changeUsername: new ChangeUsername({ accounts, unitOfWork }),
    changeRole: new ChangeRole({ accounts, access, unitOfWork, clock }),
    readAccess: new ReadUserAccess({ access, catalog: CATALOG }),
    setAccess: new SetMemberAccess({ accounts, access, unitOfWork, clock, catalog: CATALOG }),
    list: new ListMembers({ accounts, sessions, invites, access, projects, unitOfWork, clock }),
    logIn: new LogIn({ accounts, sessions, hasher, tokens, throttle, unitOfWork, clock }),
    resolve: new ResolveSession({ sessions, accounts, tokens, clock }),
  };
}
type S = ReturnType<typeof build>;

const count = (s: S, table: string): number => (s.db.raw.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;

async function seed(s: S, username: string, role: "admin" | "member", password = MEMBER_PASSWORD) {
  return s.accounts.add({ username, usernameKey: username.toLowerCase(), role, passwordHash: await s.hasher.hash(password), createdAt: "2026-11-01T00:00:00.000Z" });
}
function issueToken(s: S, userId: number): string {
  const { token, tokenHash } = s.tokens.generate();
  s.sessions.add({ tokenHash, userId, createdAt: "2026-11-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z" });
  return token;
}
const addSession = (s: S, userId: number, hash: string, expiresAt: string) => s.sessions.add({ tokenHash: hash, userId, createdAt: "2026-11-01T00:00:00.000Z", expiresAt });

describe("033 AC-3 khoá và mở khoá", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("khoá thu hồi phiên còn hạn, idempotent; mở khoá không đụng gì khác", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    s.accounts.resetPassword(m.id, m.passwordHash, T0);
    addSession(s, m.id, "s1", "2027-01-01T00:00:00.000Z");
    addSession(s, m.id, "s2", "2027-01-02T00:00:00.000Z");
    addSession(s, m.id, "s3", "2026-11-02T00:00:00.000Z");
    expect(s.lock.lock(a.id, m.id)).toEqual({ ok: true, changed: true, revoked: 2 });
    expect(s.accounts.findById(m.id)?.lockedAt).toBe(T0);
    expect(count(s, "user_session")).toBe(0);

    s.clock.set("2026-12-11T00:00:00.000Z");
    expect(s.lock.lock(a.id, m.id)).toEqual({ ok: true, changed: false, revoked: 0 });
    expect(s.accounts.findById(m.id)?.lockedAt).toBe(T0);

    const before = s.accounts.findById(m.id)!;
    expect(s.unlock.unlock(a.id, m.id)).toEqual({ ok: true, changed: true });
    expect(s.accounts.findById(m.id)).toEqual({ ...before, lockedAt: null });
    expect(count(s, "user_session")).toBe(0);
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(s.unlock.unlock(a.id, m.id)).toEqual({ ok: true, changed: false });
  });

  it("luật thao tác: chính mình, admin khác, không tồn tại; không ghi", async () => {
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    expect(s.lock.lock(a.id, a.id)).toEqual({ ok: false, error: "cannot_target_self" });
    expect(s.lock.lock(a.id, 999)).toEqual({ ok: false, error: "member_not_found" });
    expect(s.unlock.unlock(a.id, a.id)).toEqual({ ok: false, error: "cannot_target_self" });
    expect(s.accounts.list().map((x) => x.lockedAt)).toEqual([null, null]);
    expect(b.role).toBe("admin");
  });
});

describe("033 AC-4 tài khoản đã khoá không đăng nhập, không dùng phiên", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("mật khẩu đúng → account_locked, không ghi, xoá đếm; mật khẩu sai → invalid_credentials", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    s.lock.lock(a.id, m.id);
    const r = await s.logIn.logIn("Octo-Cat", MEMBER_PASSWORD, "1.2.3.4");
    expect(r).toEqual({ ok: false, error: "account_locked" });
    expect(s.accounts.findById(m.id)?.lastLoginAt).toBeNull();
    expect(count(s, "user_session")).toBe(0);
    const key = LoginThrottle.keyOf("octo-cat", "1.2.3.4");
    expect(s.throttle.reserve(key)).toMatchObject({ blocked: false });
    // đếm đã bị xoá: 5 lần sai kế tiếp mới tới ngưỡng, nhưng lần sai đầu vẫn là invalid_credentials
    expect(await s.logIn.logIn("Octo-Cat", "sai-mat-khau-1", "1.2.3.4")).toEqual({ ok: false, error: "invalid_credentials" });
  });

  it("đếm sai tăng 1 khi sai mật khẩu (giống tài khoản không khoá)", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    s.lock.lock(a.id, m.id);
    let last = null;
    for (let i = 0; i < 20; i++) {
      last = await s.logIn.logIn("Octo-Cat", "sai-mat-khau-1", "1.2.3.4");
      if (last.ok === false && last.error === "too_many_attempts") break;
    }
    expect(last).toMatchObject({ ok: false, error: "too_many_attempts" });
  });

  it("khoá giữa lúc so mật khẩu và lúc cấp phiên → account_locked, không phiên", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    let release!: () => void;
    s.hasher.gate = new Promise<void>((res) => (release = res));
    const pending = s.logIn.logIn("Octo-Cat", MEMBER_PASSWORD, "1.2.3.4");
    await new Promise((r) => setTimeout(r, 20));
    s.lock.lock(a.id, m.id);
    release();
    expect(await pending).toEqual({ ok: false, error: "account_locked" });
    expect(count(s, "user_session")).toBe(0);
    expect(s.accounts.findById(m.id)?.lastLoginAt).toBeNull();
  });

  it("đặt lại mật khẩu giữa lúc so mật khẩu và lúc cấp phiên → invalid_credentials, không phiên", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    let release!: () => void;
    s.hasher.gate = new Promise<void>((res) => (release = res));
    const pending = s.logIn.logIn("Octo-Cat", MEMBER_PASSWORD, "1.2.3.4");
    await new Promise((r) => setTimeout(r, 20));
    expect(await s.resetMember.reset(a.id, m.id)).toMatchObject({ ok: true });
    release();
    expect(await pending).toEqual({ ok: false, error: "invalid_credentials" });
    expect(count(s, "user_session")).toBe(0);
    expect(s.accounts.findById(m.id)?.lastLoginAt).toBeNull();
  });

  it("ResolveSession trả null cho phiên của tài khoản đã khoá", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    const login = await s.logIn.logIn("Octo-Cat", MEMBER_PASSWORD, "1.2.3.4");
    if (!login.ok) throw new Error("login");
    expect(s.resolve.resolve(login.sessionToken)).not.toBeNull();
    s.lock.lock(a.id, m.id);
    const { token, tokenHash } = s.tokens.generate();
    s.sessions.add({ tokenHash, userId: m.id, createdAt: T0, expiresAt: "2027-01-01T00:00:00.000Z" });
    expect(s.resolve.resolve(token)).toBeNull();
    expect(s.resolve.resolve(login.sessionToken)).toBeNull();
  });
});

describe("033 AC-5 đặt lại mật khẩu từ màn Thành viên", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("member: mật khẩu tạm, thu hồi phiên, giữ quyền; member khoá vẫn khoá", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    const k = await seed(s, "kay", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    addSession(s, m.id, "s1", "2027-01-01T00:00:00.000Z");
    addSession(s, m.id, "s2", "2027-01-02T00:00:00.000Z");
    expect(await s.resetMember.reset(a.id, m.id)).toEqual({ ok: true, temporaryPassword: TEMP, revoked: 2 });
    expect(s.accounts.findById(m.id)).toMatchObject({ mustChangePassword: true, role: "member" });
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    s.temporaryPasswords.set(TEMP, "wxyz-2345-6789-abcd");
    s.lock.lock(a.id, k.id);
    expect(await s.resetMember.reset(a.id, k.id)).toMatchObject({ ok: true });
    expect(s.accounts.findById(k.id)).toMatchObject({ mustChangePassword: true });
    expect(s.accounts.findById(k.id)?.lockedAt).not.toBeNull();
  });

  it("luật thao tác: không băm, không ghi", async () => {
    const a = await seed(s, "admin-a", "admin");
    const before = s.accounts.list();
    expect(await s.resetMember.reset(a.id, a.id)).toEqual({ ok: false, error: "cannot_target_self" });
    expect(await s.resetMember.reset(a.id, 999)).toEqual({ ok: false, error: "member_not_found" });
    expect(s.accounts.list()).toEqual(before);
  });

  it("resetById và reset(username) cho cùng hợp đồng kết quả", async () => {
    const m = await seed(s, "Octo-Cat", "member");
    const byId = await s.resetPassword.resetById(m.id);
    s.temporaryPasswords.set(TEMP, TEMP);
    const byName = await s.resetPassword.reset("octo-cat");
    expect(byId).toEqual({ ok: true, userId: m.id, username: "Octo-Cat", role: "member", temporaryPassword: TEMP, revoked: 0 });
    expect(byName).toEqual(byId);
    expect(await s.resetPassword.resetById(999)).toEqual({ ok: false, error: "user_not_found" });
  });
});

describe("033 AC-6 sửa username", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("đổi username, đăng nhập bằng tên mới, không đổi phiên/quyền", async () => {
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    await seed(s, "other-user", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    addSession(s, m.id, "s1", "2027-01-01T00:00:00.000Z");
    expect(s.changeUsername.change(a.id, m.id, "octo-dog")).toEqual({ ok: true, changed: true });
    expect(count(s, "user_session")).toBe(1);
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/1"] }]);
    expect(await s.logIn.logIn("OCTO-dog", MEMBER_PASSWORD, "1.1.1.1")).toMatchObject({ ok: true });
    expect(await s.logIn.logIn("Octo-Cat", MEMBER_PASSWORD, "1.1.1.1")).toEqual({ ok: false, error: "invalid_credentials" });
    expect(s.changeUsername.change(a.id, m.id, "OCTO-DOG")).toEqual({ ok: true, changed: true });
    expect(s.accounts.findById(m.id)?.username).toBe("OCTO-DOG");
    expect(s.changeUsername.change(a.id, m.id, "OCTO-DOG")).toEqual({ ok: true, changed: false });
  });

  it("lỗi: trùng, sai định dạng, không tồn tại; admin và chính mình được phép", async () => {
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    await seed(s, "other-user", "member");
    expect(s.changeUsername.change(a.id, m.id, "Other-User")).toEqual({ ok: false, error: "username_taken" });
    expect(s.changeUsername.change(a.id, m.id, "-bad")).toEqual({ ok: false, error: "invalid_username" });
    expect(s.changeUsername.change(a.id, 999, "x1")).toEqual({ ok: false, error: "member_not_found" });
    expect(s.changeUsername.change(a.id, a.id, "fake-admin")).toEqual({ ok: true, changed: true });
    expect(s.changeUsername.change(a.id, b.id, "b2")).toEqual({ ok: true, changed: true });
  });
});

describe("033 AC-7 sửa quyền member", () => {
  let s: S;
  beforeEach(() => {
    s = build();
  });

  it("thay toàn bộ quyền, giữ phiên; [] thu hồi; tool không cấp được; luật thao tác", async () => {
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    addSession(s, m.id, "s1", "2027-01-01T00:00:00.000Z");
    expect(s.setAccess.set(a.id, m.id, [{ tool: "translator", projects: ["org:fake/2"] }])).toEqual({ ok: true, grants: [{ tool: "translator", projects: ["org:fake/2"] }] });
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);
    expect(count(s, "user_session")).toBe(1);
    expect(s.setAccess.set(a.id, m.id, [{ tool: "admin" }])).toEqual({ ok: false, error: "tool_not_grantable" });
    expect(s.access.grantsOf(m.id)).toEqual([{ tool: "translator", projects: ["org:fake/2"] }]);
    expect(s.setAccess.set(a.id, m.id, [])).toEqual({ ok: true, grants: [] });
    expect(s.access.grantsOf(m.id)).toEqual([]);
    expect(s.setAccess.set(a.id, a.id, [])).toEqual({ ok: false, error: "cannot_target_self" });
    expect(s.setAccess.set(a.id, b.id, [])).toEqual({ ok: false, error: "target_is_admin" });
    expect(s.setAccess.set(a.id, 999, [])).toEqual({ ok: false, error: "member_not_found" });
  });
});

describe("033 AC-8 danh sách thành viên", () => {
  it("4 hàng theo id, nguồn link, quyền, trạng thái, không hash", async () => {
    const s = build();
    const a = await seed(s, "fake-user", "admin");
    s.accounts.recordLogin(a.id, T0);
    const m = await seed(s, "Octo-Cat", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1", "org:old/9"] }], T0);
    const l = await seed(s, "link-user", "member");
    s.db.raw.prepare("INSERT INTO invite_link (id, token, grants, created_by, created_at) VALUES (3, 'tok', '[]', ?, ?)").run(a.id, "2026-12-09T00:00:00.000Z");
    s.invites.markStopped(3, T0, a.id);
    s.invites.recordSignup(l.id, 3, T0);
    const k = await seed(s, "kay", "member");
    s.accounts.resetPassword(k.id, k.passwordHash, T0);
    s.accounts.lock(k.id, T0);
    addSession(s, m.id, "s1", "2027-01-01T00:00:00.000Z");

    const rows = s.list.list(a.id);
    expect(rows.map((r) => r.id)).toEqual([a.id, m.id, l.id, k.id]);
    expect(rows[0]).toMatchObject({ role: "admin", access: { kind: "full" }, source: null, isSelf: true, lastLoginAt: T0, status: "active" });
    expect(rows[1]).toMatchObject({
      status: "active",
      lastLoginAt: null,
      source: null,
      isSelf: false,
      activeSessions: 1,
      access: {
        kind: "granted",
        tools: [{ tool: "translator", projects: [{ id: "org:fake/1", title: "Fake Project", ref: "fake/1", tracked: true }, { id: "org:old/9", title: null, ref: "old/9", tracked: false }] }],
      },
    });
    expect(rows[2]?.source).toEqual({ inviteId: 3, createdAt: "2026-12-09T00:00:00.000Z", createdBy: "fake-user", status: "stopped" });
    expect(rows[3]).toMatchObject({ status: "locked", mustChangePassword: true, lockedAt: T0 });
    expect(JSON.stringify(rows)).not.toMatch(/passwordHash|scrypt\$/);
  });
});

describe("062 AC-6 khoá, mở khoá, đặt lại mật khẩu admin khác", () => {
  it("giống member; không tự nhắm; set_access lên admin vẫn từ chối; đổi username được", async () => {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin", "boss-pass-1234");
    addSession(s, b.id, "b1", "2027-01-01T00:00:00.000Z");
    addSession(s, b.id, "b2", "2027-01-02T00:00:00.000Z");
    expect(s.lock.lock(a.id, b.id)).toEqual({ ok: true, changed: true, revoked: 2 });
    expect(s.unlock.unlock(a.id, b.id)).toEqual({ ok: true, changed: true });
    addSession(s, b.id, "b3", "2027-01-01T00:00:00.000Z");
    expect(await s.resetMember.reset(a.id, b.id)).toEqual({ ok: true, temporaryPassword: TEMP, revoked: 1 });
    expect(s.accounts.findById(b.id)).toMatchObject({ mustChangePassword: true, role: "admin", lockedAt: null });
    expect(s.lock.lock(a.id, a.id)).toEqual({ ok: false, error: "cannot_target_self" });
    expect(await s.resetMember.reset(a.id, a.id)).toEqual({ ok: false, error: "cannot_target_self" });
    expect(s.setAccess.set(a.id, b.id, [])).toEqual({ ok: false, error: "target_is_admin" });
    expect(s.changeUsername.change(a.id, b.id, "boss-2")).toEqual({ ok: true, changed: true });
  });
});

describe("062 AC-7 kiểm lại người thao tác trong giao dịch", () => {
  const fallen = ["hạ", "khoá", "xoá"] as const;
  async function setup(how: (typeof fallen)[number]) {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    const fall = () => {
      if (how === "hạ") s.accounts.changeRole(a.id, "member");
      else if (how === "khoá") s.accounts.lock(a.id, T0);
      else {
        s.db.raw.prepare("DELETE FROM user_account WHERE id = ?").run(a.id);
      }
    };
    return { s, a, b, m, fall };
  }

  for (const how of fallen) {
    it(`người thao tác bị ${how} trước use case → actor_not_admin, không ghi`, async () => {
      const { s, a, b, m, fall } = await setup(how);
      fall();
      const before = s.accounts.list();
      const nope = { ok: false, error: "actor_not_admin" };
      expect(s.lock.lock(a.id, m.id)).toEqual(nope);
      expect(s.unlock.unlock(a.id, m.id)).toEqual(nope);
      expect(s.setAccess.set(a.id, m.id, [])).toEqual(nope);
      expect(s.changeRole.change(a.id, m.id, "admin")).toEqual(nope);
      expect(s.changeUsername.change(a.id, m.id, "new-name")).toEqual(nope);
      expect(await s.resetMember.reset(a.id, b.id)).toEqual(nope);
      expect(s.accounts.list()).toEqual(before);
    });
  }

  it("đặt lại mật khẩu: A bị hạ trong lúc băm → actor_not_admin, B không đổi", async () => {
    const { s, a, b, fall } = await setup("hạ");
    addSession(s, b.id, "b1", "2027-01-01T00:00:00.000Z");
    let release!: () => void;
    s.hasher.hashGate = new Promise<void>((r) => (release = r));
    const before = s.accounts.findById(b.id);
    const pending = s.resetMember.reset(a.id, b.id);
    await new Promise((r) => setTimeout(r, 20));
    fall();
    release();
    expect(await pending).toEqual({ ok: false, error: "actor_not_admin" });
    expect(s.accounts.findById(b.id)).toEqual(before);
    expect(count(s, "user_session")).toBe(1);
  });

  it("ResetPassword.reset(username) không có guard (hợp đồng CLI 060)", async () => {
    const { s, b } = await setup("hạ");
    expect(await s.resetPassword.reset("admin-b")).toMatchObject({ ok: true, userId: b.id });
  });

  it("khoá admin chưa khoá cuối cùng → last_admin (lưới an toàn, actor hệ thống ngoài HTTP)", async () => {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    s.accounts.lock(a.id, T0);
    const only = { ...s.accounts.findById(b.id)! };
    // Actor là chính một admin chưa khoá khác không tồn tại qua HTTP: dùng repo giả để actor hợp lệ nhưng đích là admin cuối.
    const racing = Object.create(s.accounts) as typeof s.accounts;
    racing.findById = (id) => (id === 999 ? { ...only, id: 999, role: "admin", lockedAt: null } : s.accounts.findById(id));
    const lock = new LockAccount({ accounts: racing, sessions: s.sessions, unitOfWork: new SqliteUnitOfWork(s.db), clock: s.clock });
    expect(lock.lock(999, b.id)).toEqual({ ok: false, error: "last_admin" });
    expect(s.accounts.findById(b.id)?.lockedAt).toBeNull();
  });
});

describe("062 AC-4 nâng member lên admin", () => {
  it("xoá hàng quyền, giữ phiên và mọi cột khác; idempotent; member khoá vẫn khoá", async () => {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "Octo-Cat", "member");
    s.access.replaceGrants(m.id, [{ tool: "translator", projects: ["org:fake/1"] }], T0);
    const token = issueToken(s, m.id);
    const before = s.accounts.findById(m.id)!;
    expect(s.changeRole.change(a.id, m.id, "admin")).toEqual({ ok: true, changed: true, from: "member", to: "admin", grantsRemoved: 1 });
    expect(s.accounts.findById(m.id)).toEqual({ ...before, role: "admin" });
    expect(s.access.grantsOf(m.id)).toEqual([]);
    expect(count(s, "user_session")).toBe(1);
    const user = s.resolve.resolve(token)!;
    expect(user.role).toBe("admin");
    expect(s.readAccess.of(user)).toMatchObject({ kind: "full" });
    expect(s.changeRole.change(a.id, m.id, "admin")).toEqual({ ok: true, changed: false, from: "admin", to: "admin", grantsRemoved: 0 });

    const k = await seed(s, "kay", "member");
    s.lock.lock(a.id, k.id);
    expect(s.accounts.countUnlockedAdmins()).toBe(2);
    expect(s.changeRole.change(a.id, k.id, "admin")).toMatchObject({ ok: true, changed: true });
    expect(s.accounts.findById(k.id)).toMatchObject({ role: "admin" });
    expect(s.accounts.findById(k.id)?.lockedAt).not.toBeNull();
    expect(s.accounts.countUnlockedAdmins()).toBe(2);
  });
});

describe("062 AC-5 hạ admin xuống member", () => {
  it("giữ phiên, không tool nào; không tự hạ; admin khoá hạ được; không tồn tại", async () => {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const b = await seed(s, "admin-b", "admin");
    const c = await seed(s, "admin-c", "admin");
    s.accounts.lock(c.id, T0);
    const token = issueToken(s, b.id);
    expect(s.changeRole.change(a.id, b.id, "member")).toEqual({ ok: true, changed: true, from: "admin", to: "member", grantsRemoved: 0 });
    expect(count(s, "user_session")).toBe(1);
    const user = s.resolve.resolve(token)!;
    expect(user.role).toBe("member");
    expect(s.readAccess.of(user)).toMatchObject({ kind: "granted", tools: [] });
    expect(count(s, "user_tool_grant")).toBe(0);
    expect(s.changeRole.change(a.id, a.id, "member")).toEqual({ ok: false, error: "cannot_target_self" });
    expect(s.accounts.findById(a.id)?.role).toBe("admin");
    expect(s.changeRole.change(a.id, c.id, "member")).toMatchObject({ ok: true, changed: true });
    expect(s.accounts.findById(c.id)).toMatchObject({ role: "member" });
    expect(s.accounts.findById(c.id)?.lockedAt).not.toBeNull();
    expect(s.changeRole.change(a.id, 999, "member")).toEqual({ ok: false, error: "member_not_found" });
  });

  it("người thao tác không còn là admin → actor_not_admin", async () => {
    const s = build();
    const a = await seed(s, "admin-a", "admin");
    const m = await seed(s, "m", "member");
    s.accounts.changeRole(a.id, "member");
    expect(s.changeRole.change(a.id, m.id, "admin")).toEqual({ ok: false, error: "actor_not_admin" });
    expect(s.changeRole.change(999, m.id, "admin")).toEqual({ ok: false, error: "actor_not_admin" });
    expect(s.accounts.findById(m.id)?.role).toBe("member");
  });

  it("hạ admin chưa khoá cuối cùng → last_admin (lưới an toàn)", async () => {
    const s = build();
    const b = await seed(s, "admin-b", "admin");
    const racing = Object.create(s.accounts) as typeof s.accounts;
    racing.findById = (id) => (id === 999 ? { ...b, id: 999 } : s.accounts.findById(id));
    const change = new ChangeRole({ accounts: racing, access: s.access, unitOfWork: new SqliteUnitOfWork(s.db), clock: s.clock });
    expect(change.change(999, b.id, "member")).toEqual({ ok: false, error: "last_admin" });
    expect(s.accounts.findById(b.id)?.role).toBe("admin");
  });
});
