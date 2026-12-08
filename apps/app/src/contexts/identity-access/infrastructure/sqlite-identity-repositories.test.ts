import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import type { NewUserAccount } from "../application/user-account-repository.port.ts";
import { sessionExpiresAt } from "../domain/session.ts";
import { CryptoSessionTokens } from "./session-tokens.ts";
import { SqliteSessionRepository } from "./sqlite-session-repository.ts";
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
    expect(a).toEqual({ id: 1, username: "Octo", usernameKey: "octo", role: "admin", passwordHash: "scrypt$x", createdAt: T, passwordChangedAt: T, lastLoginAt: null });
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

  it("recordLogin và changePassword", () => {
    accounts.add(account());
    accounts.recordLogin(1, "2026-12-02T00:00:00.000Z");
    accounts.changePassword(1, "scrypt$y", "2026-12-03T00:00:00.000Z");
    expect(accounts.findById(1)).toMatchObject({ lastLoginAt: "2026-12-02T00:00:00.000Z", passwordHash: "scrypt$y", passwordChangedAt: "2026-12-03T00:00:00.000Z", createdAt: T });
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
});
