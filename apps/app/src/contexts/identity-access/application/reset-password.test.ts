import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { FixedTemporaryPasswords } from "../infrastructure/fixed-temporary-passwords.ts";
import { CHEAP_SCRYPT_PARAMS, ScryptPasswordHasher } from "../infrastructure/scrypt-password-hasher.ts";
import { SqliteSessionRepository } from "../infrastructure/sqlite-session-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import { ListAccounts } from "./list-accounts.ts";
import { ResetPassword } from "./reset-password.ts";

const TEMP = "abcd-efgh-jkmn-pqrs";

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  const accounts = new SqliteUserAccountRepository(db);
  const sessions = new SqliteSessionRepository(db);
  const hasher = new ScryptPasswordHasher(CHEAP_SCRYPT_PARAMS);
  const temporaryPasswords = new FixedTemporaryPasswords([TEMP]);
  const reset = new ResetPassword({ accounts, sessions, hasher, temporaryPasswords, unitOfWork: new SqliteUnitOfWork(db), clock });
  const list = new ListAccounts({ accounts, sessions, clock });
  return { db, clock, accounts, sessions, hasher, temporaryPasswords, reset, list };
}

const count = (db: ReturnType<typeof build>["db"], table: string): number => (db.raw.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;

describe("060 AC-3 ResetPassword", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  async function seed(username: string, role: "admin" | "member", password = "old-password-1") {
    return s.accounts.add({ username, usernameKey: username.toLowerCase(), role, passwordHash: await s.hasher.hash(password), createdAt: "2026-11-01T00:00:00.000Z" });
  }
  const addSession = (userId: number, hash: string, expiresAt: string) => s.sessions.add({ tokenHash: hash, userId, createdAt: "2026-11-01T00:00:00.000Z", expiresAt });

  it("đặt lại: mật khẩu tạm, cờ bật, thu hồi phiên còn hạn, quyền không đổi", async () => {
    const a = await seed("Octo-Cat", "member");
    addSession(a.id, "s1", "2027-01-01T00:00:00.000Z");
    addSession(a.id, "s2", "2027-01-02T00:00:00.000Z");
    addSession(a.id, "s3", "2026-11-02T00:00:00.000Z");
    const r = await s.reset.reset("  octo-cat ");
    expect(r).toEqual({ ok: true, userId: a.id, username: "Octo-Cat", role: "member", temporaryPassword: TEMP, revoked: 2 });
    expect(count(s.db, "user_session")).toBe(0);
    const after = s.accounts.findById(a.id)!;
    expect(await s.hasher.verify("old-password-1", after.passwordHash)).toBe(false);
    expect(await s.hasher.verify(TEMP, after.passwordHash)).toBe(true);
    expect(after).toMatchObject({ mustChangePassword: true, passwordChangedAt: s.clock.now().toISOString(), role: "member" });
  });

  it("không có tài khoản / username sai dạng → user_not_found, DB không đổi", async () => {
    expect(await s.reset.reset("nobody")).toEqual({ ok: false, error: "user_not_found" });
    const a = await seed("bob", "member");
    const before = s.accounts.findById(a.id);
    expect(await s.reset.reset("nobody")).toEqual({ ok: false, error: "user_not_found" });
    expect(await s.reset.reset("--x")).toEqual({ ok: false, error: "user_not_found" });
    expect(s.accounts.findById(a.id)).toEqual(before);
  });

  it("trùng username thì sinh lại", async () => {
    await seed("abcd-efgh-jkmn-pqrs", "member");
    s.temporaryPasswords.set("abcd-efgh-jkmn-pqrs", "wxyz-2345-6789-abcd");
    const r = await s.reset.reset("abcd-efgh-jkmn-pqrs");
    expect(r).toMatchObject({ ok: true, temporaryPassword: "wxyz-2345-6789-abcd" });
  });

  it("sinh trùng username 3 lần → ném", async () => {
    await seed("abcd-efgh-jkmn-pqrs", "member");
    await expect(s.reset.reset("abcd-efgh-jkmn-pqrs")).rejects.toThrow();
  });
});

describe("060 AC-4 ListAccounts", () => {
  it("theo id, đếm phiên còn hạn, không có hash", async () => {
    const s = build();
    const alice = s.accounts.add({ username: "alice", usernameKey: "alice", role: "admin", passwordHash: "h1", createdAt: "2026-11-01T00:00:00.000Z" });
    s.accounts.recordLogin(alice.id, "2026-11-30T00:00:00.000Z");
    const bob = s.accounts.add({ username: "bob", usernameKey: "bob", role: "member", passwordHash: "h2", createdAt: "2026-11-02T00:00:00.000Z" });
    s.accounts.resetPassword(bob.id, "h3", "2026-11-03T00:00:00.000Z");
    s.sessions.add({ tokenHash: "x", userId: bob.id, createdAt: "2026-11-03T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z" });
    s.sessions.add({ tokenHash: "y", userId: bob.id, createdAt: "2026-11-03T00:00:00.000Z", expiresAt: "2026-11-04T00:00:00.000Z" });
    const rows = s.list.list();
    expect(rows).toEqual([
      { id: 1, username: "alice", role: "admin", createdAt: "2026-11-01T00:00:00.000Z", lastLoginAt: "2026-11-30T00:00:00.000Z", passwordChangedAt: "2026-11-01T00:00:00.000Z", mustChangePassword: false, lockedAt: null, activeSessions: 0 },
      { id: 2, username: "bob", role: "member", createdAt: "2026-11-02T00:00:00.000Z", lastLoginAt: null, passwordChangedAt: "2026-11-03T00:00:00.000Z", mustChangePassword: true, lockedAt: null, activeSessions: 1 },
    ]);
    expect(JSON.stringify(rows)).not.toContain("passwordHash");
  });
});
