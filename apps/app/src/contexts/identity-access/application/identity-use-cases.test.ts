import { beforeEach, describe, expect, it, vi } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../shared/testing/recording-event-bus.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../infrastructure/scrypt-password-hasher.ts";
import { CryptoSessionTokens } from "../infrastructure/session-tokens.ts";
import { SqliteSessionRepository } from "../infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import { AuthState } from "./auth-state.ts";
import { ChangePassword } from "./change-password.ts";
import { LogIn } from "./log-in.ts";
import { LogOut } from "./log-out.ts";
import { LoginThrottle } from "./login-throttle.ts";
import { ResolveSession } from "./resolve-session.ts";
import { SetUpFirstAdmin } from "./set-up-first-admin.ts";

const P = "mat-khau-dung-1";

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const hasher = new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
  const tokens = new CryptoSessionTokens();
  const unitOfWork = new SqliteUnitOfWork(db);
  const events = new RecordingEventBus();
  const throttle = new LoginThrottle(clock);
  const base = { accounts, sessions, hasher, tokens, unitOfWork, clock };
  return {
    db, clock, accounts, sessions, hasher, tokens, events, throttle,
    setUp: new SetUpFirstAdmin({ ...base, events }),
    logIn: new LogIn({ ...base, throttle }),
    resolve: new ResolveSession({ sessions, accounts, tokens, clock }),
    logOut: new LogOut(sessions),
    changePassword: new ChangePassword({ ...base, throttle }),
    authState: new AuthState(accounts),
  };
}

const count = (db: ReturnType<typeof build>["db"], table: string): number => (db.raw.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;

describe("029 AC-5 phiên: tạo, tra, hết hạn, thu hồi", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("token 43 ký tự, hạn 30 ngày; resolve đúng/sai; hết hạn đúng giây; resolve không ghi", async () => {
    const r = await s.setUp.setUp("octo-cat", P);
    if (!r.ok) throw new Error("setup");
    expect(r.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = s.db.raw.prepare("SELECT * FROM user_session").get() as { expires_at: string };
    expect(row.expires_at).toBe("2026-12-31T03:00:00.000Z");
    const writes = vi.spyOn(s.db.raw, "prepare");
    expect(s.resolve.resolve(r.sessionToken)).toEqual({ userId: r.userId, username: "octo-cat", role: "admin", sessionTokenHash: s.tokens.hash(r.sessionToken), mustChangePassword: false });
    expect(s.resolve.resolve("sai")).toBeNull();
    expect(writes.mock.calls.every(([sql]) => /^\s*SELECT/i.test(sql))).toBe(true);
    s.clock.set("2026-12-31T02:59:59Z");
    expect(s.resolve.resolve(r.sessionToken)).not.toBeNull();
    s.clock.set("2026-12-31T03:00:00Z");
    expect(s.resolve.resolve(r.sessionToken)).toBeNull();
  });

  it("xoá phiên → resolve null; phiên khác của cùng tài khoản còn", async () => {
    const r = await s.setUp.setUp("octo-cat", P);
    if (!r.ok) throw new Error("setup");
    const second = await s.logIn.logIn("octo-cat", P, "10.0.0.1");
    if (!second.ok) throw new Error("login");
    s.logOut.logOut(s.tokens.hash(r.sessionToken));
    expect(s.resolve.resolve(r.sessionToken)).toBeNull();
    expect(s.resolve.resolve(second.sessionToken)).not.toBeNull();
  });
});

describe("029 AC-6 SetUpFirstAdmin", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("tạo admin + phiên + FirstAdminCreated và AccountCreated (103) cùng lô; lần hai → already_set_up không event", async () => {
    expect(s.authState.current()).toBe("setup_required");
    const r = await s.setUp.setUp("octo-cat", P);
    expect(r).toMatchObject({ ok: true, user: { username: "octo-cat", role: "admin" } });
    expect(count(s.db, "user_account")).toBe(1);
    expect(count(s.db, "user_session")).toBe(1);
    expect(s.events.published).toEqual([
      { type: "FirstAdminCreated", userId: 1, viewerId: "user:1", occurredAt: "2026-12-01T03:00:00.000Z" },
      { type: "AccountCreated", userId: 1, viewerId: "user:1", role: "admin", occurredAt: "2026-12-01T03:00:00.000Z" },
    ]);
    expect(s.authState.current()).toBe("ready");

    expect(await s.setUp.setUp("khac", P)).toEqual({ ok: false, error: "already_set_up" });
    expect(count(s.db, "user_account")).toBe(1);
    expect(s.events.published).toHaveLength(2);
  });

  it("hai lời gọi đồng thời → đúng một thành công", async () => {
    const results = await Promise.all([s.setUp.setUp("a-user", P), s.setUp.setUp("b-user", P)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "already_set_up" }]);
    expect(count(s.db, "user_account")).toBe(1);
    expect(s.events.published).toHaveLength(2);
  });

  it("username hoặc mật khẩu sai chính sách → mã tương ứng, không ghi gì", async () => {
    expect(await s.setUp.setUp("-bad", P)).toEqual({ ok: false, error: "invalid_username" });
    expect(await s.setUp.setUp("octo", "ngan")).toEqual({ ok: false, error: "password_too_short" });
    expect(await s.setUp.setUp("octo", "a".repeat(129))).toEqual({ ok: false, error: "password_too_long" });
    expect(await s.setUp.setUp("octo-cat-user", "OCTO-CAT-USER")).toEqual({ ok: false, error: "password_same_as_username" });
    expect(count(s.db, "user_account")).toBe(0);
    expect(s.events.published).toEqual([]);
  });

  it("handler event ném lỗi → rollback, không có tài khoản hay phiên", async () => {
    s.events.failWhen = () => true;
    await expect(s.setUp.setUp("octo-cat", P)).rejects.toThrow();
    expect(count(s.db, "user_account")).toBe(0);
    expect(count(s.db, "user_session")).toBe(0);
  });
});

describe("029 AC-7 LogIn và giới hạn sai", () => {
  let s: ReturnType<typeof build>;
  beforeEach(async () => {
    s = build();
    await s.setUp.setUp("Octo-Cat", P);
    s.clock.set("2026-12-02T00:00:00Z");
  });

  it("đúng (không phân biệt hoa thường): lastLoginAt, phiên mới, xoá phiên hết hạn của mọi tài khoản", async () => {
    s.db.raw.prepare("INSERT INTO user_session (token_hash, user_id, created_at, expires_at) VALUES ('old', 1, 't', '2026-12-01T00:00:00.000Z')").run();
    const r = await s.logIn.logIn("octo-cat", P, "10.0.0.5");
    expect(r).toMatchObject({ ok: true, user: { username: "Octo-Cat", role: "admin" } });
    expect(s.accounts.findById(1)?.lastLoginAt).toBe("2026-12-02T00:00:00.000Z");
    expect(s.sessions.findByTokenHash("old")).toBeNull();
    expect(count(s.db, "user_session")).toBe(2);
  });

  it("sai mật khẩu và username không tồn tại → cùng invalid_credentials; vẫn verify một lần", async () => {
    const verify = vi.spyOn(s.hasher, "verify");
    expect(await s.logIn.logIn("Octo-Cat", "sai-mat-khau-1", "10.0.0.5")).toEqual({ ok: false, error: "invalid_credentials" });
    expect(verify).toHaveBeenCalledTimes(1);
    verify.mockClear();
    expect(await s.logIn.logIn("khong-co", P, "10.0.0.5")).toEqual({ ok: false, error: "invalid_credentials" });
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it("5 lần sai → lần 6 kể cả đúng bị chặn, không verify; địa chỉ khác vẫn vào; hết cửa sổ vào lại", async () => {
    for (let i = 0; i < 5; i++) await s.logIn.logIn("octo-cat", "sai-mat-khau-1", "10.0.0.5");
    s.clock.set("2026-12-02T00:05:00Z");
    const verify = vi.spyOn(s.hasher, "verify");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toEqual({ ok: false, error: "too_many_attempts", retryAfterSec: 10 * 60 });
    expect(verify).not.toHaveBeenCalled();
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.6")).toMatchObject({ ok: true });
    s.clock.set("2026-12-02T00:15:00Z");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toMatchObject({ ok: true });
    // đếm về 0: cần đủ 5 lần sai nữa mới bị chặn
    for (let i = 0; i < 4; i++) await s.logIn.logIn("octo-cat", "sai-mat-khau-1", "10.0.0.5");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toMatchObject({ ok: true });
  });

  it("10 lời gọi đồng thời với hasher chậm, sai mật khẩu → tối đa 5 lần verify, còn lại too_many_attempts", async () => {
    const verify = vi.spyOn(s.hasher, "verify").mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return false;
    });
    const results = await Promise.all(Array.from({ length: 10 }, () => s.logIn.logIn("octo-cat", "sai-mat-khau-1", "10.0.0.5")));
    expect(verify).toHaveBeenCalledTimes(5);
    expect(results.filter((r) => !r.ok && r.error === "too_many_attempts")).toHaveLength(5);
    expect(results.filter((r) => !r.ok && r.error === "invalid_credentials")).toHaveLength(5);
  });

  it("LoginThrottle: trần số khoá, đầy thì dọn khoá hết hạn rồi bỏ khoá cũ nhất", () => {
    const t = new LoginThrottle(s.clock, 3);
    for (const k of ["a", "b", "c"]) t.recordFailure(k);
    expect(t.size).toBe(3);
    t.recordFailure("d");
    expect(t.size).toBe(3);
    expect(t.check("a")).toEqual({ blocked: false });
    s.clock.set("2026-12-02T00:20:00Z");
    t.recordFailure("e");
    expect(t.size).toBe(1);
  });

  it("4 lần sai rồi 1 lần đúng → đếm về 0", async () => {
    for (let i = 0; i < 4; i++) await s.logIn.logIn("octo-cat", "sai-mat-khau-1", "10.0.0.5");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toMatchObject({ ok: true });
    for (let i = 0; i < 4; i++) await s.logIn.logIn("octo-cat", "sai-mat-khau-1", "10.0.0.5");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toMatchObject({ ok: true });
  });

  it("chưa có tài khoản → setup_required", async () => {
    const empty = build();
    expect(await empty.logIn.logIn("octo-cat", P, "10.0.0.5")).toEqual({ ok: false, error: "setup_required" });
  });
});

describe("029 AC-8 ChangePassword", () => {
  let s: ReturnType<typeof build>;
  let tokens: string[];
  const NEW = "mat-khau-moi-12";

  beforeEach(async () => {
    s = build();
    const first = await s.setUp.setUp("octo-cat", P);
    if (!first.ok) throw new Error("setup");
    const s2 = await s.logIn.logIn("octo-cat", P, "10.0.0.5");
    const s3 = await s.logIn.logIn("octo-cat", P, "10.0.0.5");
    if (!s2.ok || !s3.ok) throw new Error("login");
    tokens = [first.sessionToken, s2.sessionToken, s3.sessionToken];
    s.clock.set("2026-12-02T00:00:00Z");
  });

  const current = () => {
    const u = s.resolve.resolve(tokens[0] ?? "");
    if (!u) throw new Error("no session");
    return u;
  };

  it("lỗi không đổi gì; sai mật khẩu hiện tại tính vào throttle", async () => {
    const before = s.accounts.findById(1);
    expect(await s.changePassword.change(current(), "sai-mat-khau-1", NEW, "10.0.0.5")).toEqual({ ok: false, error: "wrong_current_password" });
    expect(await s.changePassword.change(current(), P, P, "10.0.0.5")).toEqual({ ok: false, error: "password_unchanged" });
    expect(await s.changePassword.change(current(), P, "ngan", "10.0.0.5")).toEqual({ ok: false, error: "password_too_short" });
    expect(s.accounts.findById(1)).toEqual(before);
    expect(tokens.every((t) => s.resolve.resolve(t) !== null)).toBe(true);
    // 4 lần sai nữa (tổng 5) → lần kế bị chặn
    for (let i = 0; i < 4; i++) await s.changePassword.change(current(), "sai-mat-khau-1", NEW, "10.0.0.5");
    expect(await s.changePassword.change(current(), P, NEW, "10.0.0.5")).toMatchObject({ ok: false, error: "too_many_attempts" });
  });

  it("thành công: thu hồi S1..S3, một phiên mới, passwordChangedAt; mật khẩu cũ hết dùng", async () => {
    const r = await s.changePassword.change(current(), P, NEW, "10.0.0.5");
    expect(r).toMatchObject({ ok: true, revoked: 3 });
    if (!r.ok) return;
    expect(tokens.every((t) => s.resolve.resolve(t) === null)).toBe(true);
    expect(s.resolve.resolve(r.sessionToken)).not.toBeNull();
    expect(count(s.db, "user_session")).toBe(1);
    expect(s.accounts.findById(1)?.passwordChangedAt).toBe("2026-12-02T00:00:00.000Z");
    expect(await s.logIn.logIn("octo-cat", P, "10.0.0.5")).toEqual({ ok: false, error: "invalid_credentials" });
    expect(await s.logIn.logIn("octo-cat", NEW, "10.0.0.5")).toMatchObject({ ok: true });
  });
});

describe("060 AC-5 đăng nhập và đổi mật khẩu khi buộc đổi", () => {
  it("LogIn/ResolveSession mang cờ; ChangePassword tắt cờ, forced, thu hồi, cấp phiên mới", async () => {
    const s = build();
    const r = await s.setUp.setUp("octo-cat", P);
    if (!r.ok) throw new Error("setup");
    const T = "tam-thoi-1234-abcd";
    s.accounts.resetPassword(r.userId, await s.hasher.hash(T), s.clock.now().toISOString());
    const login = await s.logIn.logIn("octo-cat", T, "10.0.0.1");
    if (!login.ok) throw new Error("login");
    expect(login.user.mustChangePassword).toBe(true);
    expect(s.resolve.resolve(login.sessionToken)).toMatchObject({ mustChangePassword: true });
    const user = s.resolve.resolve(login.sessionToken)!;

    expect(await s.changePassword.change(user, T, T, "10.0.0.1")).toEqual({ ok: false, error: "password_unchanged" });
    const changed = await s.changePassword.change(user, T, "new-password-99", "10.0.0.1");
    expect(changed).toMatchObject({ ok: true, revoked: 2, forced: true });
    expect(s.accounts.findById(r.userId)?.mustChangePassword).toBe(false);
    expect(s.resolve.resolve(login.sessionToken)).toBeNull();
    if (!changed.ok) throw new Error("change");
    expect(s.resolve.resolve(changed.sessionToken)).toMatchObject({ mustChangePassword: false });

    const again = await s.changePassword.change(s.resolve.resolve(changed.sessionToken)!, "new-password-99", "another-pass-77", "10.0.0.1");
    expect(again).toMatchObject({ ok: true, forced: false });
  });
});
