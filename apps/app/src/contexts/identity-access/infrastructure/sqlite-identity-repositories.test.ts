import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import type { NewUserAccount } from "../application/user-account-repository.port.ts";
import { sessionExpiresAt } from "../domain/session.ts";
import { CryptoSessionTokens } from "./session-tokens.ts";
import { SqliteSessionRepository } from "./sqlite-session-repository.ts";
import { SqliteGitHubLoginCheckRepository } from "./sqlite-github-login-check-repository.ts";
import { SqliteMatchedGitHubLogins } from "./sqlite-matched-github-logins.ts";
import { SqliteUserAccountRepository } from "./sqlite-user-account-repository.ts";

const T = "2026-12-01T03:00:00.000Z";
const account = (over: Partial<NewUserAccount> = {}): NewUserAccount => ({ username: "Octo", usernameKey: "octo", role: "admin", passwordHash: "scrypt$x", createdAt: T, ...over });

describe("029 AC-4 SqliteUserAccountRepository + SqliteSessionRepository", () => {
  let db: Database;
  let accounts: SqliteUserAccountRepository;
  let sessions: SqliteSessionRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    accounts = new SqliteUserAccountRepository(db);
    sessions = new SqliteSessionRepository(db);
  });

  it("thêm, đọc theo khoá và id, đếm", () => {
    expect(accounts.count()).toBe(0);
    const a = accounts.add(account());
    expect(a).toEqual({ id: 1, username: "Octo", usernameKey: "octo", role: "admin", passwordHash: "scrypt$x", createdAt: T, passwordChangedAt: T, lastLoginAt: null, mustChangePassword: false, lockedAt: null, githubLogin: null });
    expect(accounts.findByUsernameKey("octo")).toEqual(a);
    expect(accounts.findById(1)).toEqual(a);
    expect(accounts.findByUsernameKey("khac")).toBeNull();
    expect(accounts.findById(9)).toBeNull();
    expect(accounts.count()).toBe(1);
  });

  it("username trùng không phân biệt hoa thường (cùng usernameKey) → lỗi", () => {
    accounts.add(account());
    expect(() => accounts.add(account({ username: "octo" }))).toThrow();
    expect(accounts.count()).toBe(1);
  });

  it("033 AC-2 lock, unlock, changeUsername, list mang lockedAt", () => {
    accounts.add(account());
    accounts.add(account({ username: "B", usernameKey: "b", role: "member" }));
    accounts.lock(2, T);
    expect(accounts.findById(2)?.lockedAt).toBe(T);
    expect(accounts.list().map((a) => a.lockedAt)).toEqual([null, T]);
    accounts.unlock(2);
    expect(accounts.findById(2)?.lockedAt).toBeNull();
    accounts.changeUsername(2, "New-Name", "new-name");
    expect(accounts.findById(2)).toMatchObject({ username: "New-Name", usernameKey: "new-name" });
    expect(accounts.findByUsernameKey("b")).toBeNull();
    expect(() => accounts.changeUsername(2, "OCTO", "octo")).toThrow(/UNIQUE/);
  });

  it("recordLogin và changePassword", () => {
    accounts.add(account());
    accounts.recordLogin(1, "2026-12-02T00:00:00.000Z");
    accounts.changePassword(1, "scrypt$y", "2026-12-03T00:00:00.000Z");
    expect(accounts.findById(1)).toMatchObject({ lastLoginAt: "2026-12-02T00:00:00.000Z", passwordHash: "scrypt$y", passwordChangedAt: "2026-12-03T00:00:00.000Z", createdAt: T });
  });

  it("060 AC-2 resetPassword bật cờ, changePassword tắt, list theo id, countActiveByUser", () => {
    accounts.add(account());
    accounts.add(account({ username: "B", usernameKey: "b", role: "member" }));
    const at = "2026-12-05T00:00:00.000Z";
    accounts.resetPassword(1, "scrypt$new", at);
    expect(accounts.findById(1)).toMatchObject({ passwordHash: "scrypt$new", passwordChangedAt: at, mustChangePassword: true });
    expect(accounts.findById(2)?.mustChangePassword).toBe(false);
    accounts.changePassword(1, "scrypt$other", "2026-12-06T00:00:00.000Z");
    expect(accounts.findById(1)?.mustChangePassword).toBe(false);
    expect(accounts.list().map((a) => a.id)).toEqual([1, 2]);

    const now = "2026-12-10T00:00:00.000Z";
    sessions.add({ tokenHash: "a", userId: 1, createdAt: T, expiresAt: "2026-12-11T00:00:00.000Z" });
    sessions.add({ tokenHash: "b", userId: 1, createdAt: T, expiresAt: "2026-12-12T00:00:00.000Z" });
    sessions.add({ tokenHash: "c", userId: 1, createdAt: T, expiresAt: now });
    sessions.add({ tokenHash: "d", userId: 2, createdAt: T, expiresAt: "2026-12-09T00:00:00.000Z" });
    expect(sessions.countActiveByUser(now)).toEqual(new Map([[1, 2]]));
  });

  it("phiên: lưu băm (không có token), đọc, xoá một, xoá mọi phiên của tài khoản", () => {
    accounts.add(account());
    accounts.add(account({ username: "B", usernameKey: "b" }));
    const tokens = new CryptoSessionTokens();
    const mk = (userId: number) => {
      const t = tokens.generate();
      sessions.add({ tokenHash: t.tokenHash, userId, createdAt: T, expiresAt: sessionExpiresAt(T) });
      return t;
    };
    const s1 = mk(1);
    const s2 = mk(1);
    const s3 = mk(2);
    expect(sessions.findByTokenHash(s1.tokenHash)).toEqual({ tokenHash: s1.tokenHash, userId: 1, createdAt: T, expiresAt: "2026-12-31T03:00:00.000Z" });
    expect(sessions.findByTokenHash(s1.token)).toBeNull();
    const dump = JSON.stringify(db.raw.prepare("SELECT * FROM user_session").all());
    expect(dump).not.toContain(s1.token);
    sessions.deleteByTokenHash(s1.tokenHash);
    expect(sessions.findByTokenHash(s1.tokenHash)).toBeNull();
    expect(sessions.findByTokenHash(s2.tokenHash)).not.toBeNull();
    expect(sessions.deleteAllOfUser(1)).toBe(1);
    expect(sessions.findByTokenHash(s3.tokenHash)).not.toBeNull();
  });

  it("deleteExpired xoá phiên có expiresAt <= now, của mọi tài khoản", () => {
    accounts.add(account());
    sessions.add({ tokenHash: "a", userId: 1, createdAt: T, expiresAt: "2026-12-10T00:00:00.000Z" });
    sessions.add({ tokenHash: "b", userId: 1, createdAt: T, expiresAt: "2026-12-20T00:00:00.000Z" });
    expect(sessions.deleteExpired("2026-12-10T00:00:00.000Z")).toBe(1);
    expect(sessions.findByTokenHash("a")).toBeNull();
    expect(sessions.findByTokenHash("b")).not.toBeNull();
  });

  it("clearAllTables xoá cả hai bảng; tài khoản thêm sau đó có id 1", () => {
    accounts.add(account());
    sessions.add({ tokenHash: "a", userId: 1, createdAt: T, expiresAt: sessionExpiresAt(T) });
    clearAllTables(db);
    expect(accounts.count()).toBe(0);
    expect(sessions.findByTokenHash("a")).toBeNull();
    expect(accounts.add(account()).id).toBe(1);
  });

  it("phiên của tài khoản không tồn tại bị khoá ngoại chặn", () => {
    expect(() => sessions.add({ tokenHash: "a", userId: 5, createdAt: T, expiresAt: T })).toThrow();
  });

  it("062 AC-3 changeRole và countUnlockedAdmins", () => {
    const a = accounts.add(account({ username: "A", usernameKey: "a" }));
    const b = accounts.add(account({ username: "B", usernameKey: "b" }));
    const m = accounts.add(account({ username: "M", usernameKey: "m", role: "member" }));
    accounts.lock(b.id, T);
    expect(accounts.countUnlockedAdmins()).toBe(1);
    accounts.changeRole(m.id, "admin");
    expect(accounts.findById(m.id)).toEqual({ ...m, role: "admin" });
    expect(accounts.countUnlockedAdmins()).toBe(2);
    accounts.changeRole(m.id, "member");
    expect(accounts.countUnlockedAdmins()).toBe(1);
    expect(accounts.findById(a.id)?.role).toBe("admin");
  });
});

describe("104 GitHub login: cột github_login + SqliteGitHubLoginCheckRepository", () => {
  it("setGitHubLogin ghi/xoá; kết quả tra ghi đè theo tài khoản", () => {
    const db = openAppStorage({ path: ":memory:" });
    const accounts = new SqliteUserAccountRepository(db);
    const checks = new SqliteGitHubLoginCheckRepository(db);
    const a = accounts.add(account());
    accounts.setGitHubLogin(a.id, "octo-gh");
    expect(accounts.findById(a.id)?.githubLogin).toBe("octo-gh");
    accounts.setGitHubLogin(a.id, null);
    expect(accounts.findById(a.id)?.githubLogin).toBeNull();
    expect(checks.find(a.id)).toBeNull();
    const first = { userId: a.id, loginKey: "octo", result: "matched" as const, githubLogin: "Octo", reason: null, checkedAt: T };
    checks.save(first);
    expect(checks.find(a.id)).toEqual(first);
    const second = { userId: a.id, loginKey: "octo-gh", result: "unchecked" as const, githubLogin: null, reason: "network", checkedAt: "2026-12-01T04:00:00.000Z" };
    checks.save(second);
    expect(checks.find(a.id)).toEqual(second);
    expect((db.raw.prepare("SELECT count(*) n FROM github_login_check").get() as { n: number }).n).toBe(1);
  });
});

describe("105 AC-8 SqliteMatchedGitHubLogins: người xem đã khớp theo khoá login", () => {
  it("chỉ matched của login hiệu lực hiện tại (bất kể tuổi); not_found, khoá cũ, khoá ngoài tập bị bỏ", () => {
    const db = openAppStorage({ path: ":memory:" });
    const accounts = new SqliteUserAccountRepository(db);
    const checks = new SqliteGitHubLoginCheckRepository(db);
    const query = new SqliteMatchedGitHubLogins(db);
    const old = "2026-11-01T00:00:00.000Z";
    const u1 = accounts.add(account({ username: "dn", usernameKey: "dn" }));
    accounts.setGitHubLogin(u1.id, "DN-GitHub");
    checks.save({ userId: u1.id, loginKey: "dn-github", result: "matched", githubLogin: "DN-GitHub", reason: null, checkedAt: old });
    const u2 = accounts.add(account({ username: "fake-user", usernameKey: "fake-user" }));
    checks.save({ userId: u2.id, loginKey: "fake-user", result: "not_found", githubLogin: null, reason: null, checkedAt: T });
    const u3 = accounts.add(account({ username: "x", usernameKey: "x" }));
    checks.save({ userId: u3.id, loginKey: "y", result: "matched", githubLogin: "y", reason: null, checkedAt: T });
    const u4 = accounts.add(account({ username: "Other", usernameKey: "other" }));
    checks.save({ userId: u4.id, loginKey: "other", result: "matched", githubLogin: "Other", reason: null, checkedAt: T });

    expect(query.matchedUserIdsOf(["dn-github", "fake-user", "x", "y"])).toEqual([u1.id]);
    expect(query.matchedUserIdsOf(["dn-github", "dn-github", "other"])).toEqual([u1.id, u4.id]);
    expect(query.matchedUserIdsOf([])).toEqual([]);
    // 230: chưa tra, tra lỗi, hay kết quả của login cũ vẫn tính; chỉ loại login GitHub nói là không có.
    const u5 = accounts.add(account({ username: "Loi", usernameKey: "loi" }));
    checks.save({ userId: u5.id, loginKey: "loi", result: "unchecked", githubLogin: null, reason: "network", checkedAt: T });
    const u6 = accounts.add(account({ username: "moi", usernameKey: "moi" }));
    expect(query.possibleUserIdsOf(["dn", "dn-github", "fake-user", "x", "y", "loi", "moi"])).toEqual([u1.id, u3.id, u5.id, u6.id]);
    expect(query.possibleUserIdsOf([])).toEqual([]);
    accounts.setGitHubLogin(u2.id, "doi-roi");
    expect(query.possibleUserIdsOf(["fake-user", "doi-roi"])).toEqual([u2.id]);
    accounts.setGitHubLogin(u2.id, null);
    // Đổi login hiệu lực làm kết quả cũ hết hiệu lực.
    accounts.setGitHubLogin(u1.id, "dn-new");
    expect(query.matchedUserIdsOf(["dn-github"])).toEqual([]);
  });
});
