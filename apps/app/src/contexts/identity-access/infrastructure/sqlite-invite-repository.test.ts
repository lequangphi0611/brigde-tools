import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import { SqliteInviteRepository } from "./sqlite-invite-repository.ts";
import { SqliteUserAccountRepository } from "./sqlite-user-account-repository.ts";

const T = "2026-12-10T01:00:00.000Z";
const T1 = "2026-12-10T01:01:00.000Z";
const grants = [{ tool: "translator", projects: ["org:fake/1"] }];
const base = { token: "tok-1", grants, createdBy: 1, createdAt: T, expiresAt: "2026-12-17T01:00:00.000Z" };

describe("058 AC-3 SqliteInviteRepository", () => {
  let db: Database;
  let repo: SqliteInviteRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteInviteRepository(db);
    new SqliteUserAccountRepository(db).add({ username: "A", usernameKey: "a", role: "admin", passwordHash: "h", createdAt: T });
  });

  it("add rồi findById trả đúng grants và expiresAt (kể cả null)", () => {
    const id = repo.add(base);
    expect(repo.findById(id)).toEqual({ id, ...base, stoppedAt: null, stoppedBy: null });
    const id2 = repo.add({ ...base, token: "tok-2", expiresAt: null, grants: [{ tool: "x", projects: null }] });
    expect(repo.findById(id2)).toMatchObject({ expiresAt: null, grants: [{ tool: "x", projects: null }] });
    expect(repo.findById(99)).toBeNull();
  });

  it("list: mới nhất trước, rồi id giảm", () => {
    const a = repo.add(base);
    const b = repo.add({ ...base, token: "tok-2", createdAt: T1 });
    const c = repo.add({ ...base, token: "tok-3", createdAt: T1 });
    expect(repo.list().map((i) => i.id)).toEqual([c, b, a]);
  });

  it("markStopped ghi stopped_at, stopped_by", () => {
    const id = repo.add(base);
    repo.markStopped(id, T1, 1);
    expect(repo.findById(id)).toMatchObject({ stoppedAt: T1, stoppedBy: 1 });
  });

  it("ràng buộc: khoá ngoại, UNIQUE token, CHECK stopped", () => {
    expect(() => repo.add({ ...base, createdBy: 99 })).toThrow(/FOREIGN KEY/);
    repo.add(base);
    expect(() => repo.add(base)).toThrow(/UNIQUE/);
    expect(() => db.raw.prepare("UPDATE invite_link SET stopped_at = 't' WHERE id = 1").run()).toThrow(/CHECK/);
  });

  it("JSON hỏng → ném", () => {
    const id = repo.add(base);
    db.raw.prepare("UPDATE invite_link SET grants = 'not json' WHERE id = ?").run(id);
    expect(() => repo.findById(id)).toThrow();
  });

  it("clearAllTables xoá invite_link", () => {
    repo.add(base);
    clearAllTables(db);
    expect(repo.list()).toEqual([]);
  });
});

describe("059 AC-3 SqliteInviteRepository: tra token, link nguồn, đếm", () => {
  let db: Database;
  let repo: SqliteInviteRepository;
  const users = () => new SqliteUserAccountRepository(db);
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteInviteRepository(db);
    users().add({ username: "A", usernameKey: "a", role: "admin", passwordHash: "h", createdAt: T });
  });
  const member = (n: string) => users().add({ username: n, usernameKey: n, role: "member", passwordHash: "h", createdAt: T }).id;

  it("findByToken trả đúng link, token lạ → null", () => {
    const id = repo.add(base);
    repo.add({ ...base, token: "tok-2" });
    expect(repo.findByToken("tok-1")).toEqual({ id, ...base, stoppedAt: null, stoppedBy: null });
    expect(repo.findByToken("khong-co")).toBeNull();
  });

  it("recordSignup + signupCounts; link không ai vào không có trong map; khoá ngoại và PRIMARY KEY", () => {
    const l1 = repo.add(base);
    const l2 = repo.add({ ...base, token: "tok-2" });
    repo.add({ ...base, token: "tok-3" });
    const [u1, u2, u3] = [member("u1"), member("u2"), member("u3")] as [number, number, number];
    repo.recordSignup(u1, l1, T);
    repo.recordSignup(u2, l1, T);
    repo.recordSignup(u3, l2, T);
    expect(repo.signupCounts()).toEqual(new Map([[l1, 2], [l2, 1]]));
    expect(repo.signupSources()).toEqual(new Map([[u1, l1], [u2, l1], [u3, l2]]));
    expect([repo.signupCountOf(l1), repo.signupCountOf(l2), repo.signupCountOf(99)]).toEqual([2, 1, 0]);
    expect(() => repo.recordSignup(u1, l2, T)).toThrow(/UNIQUE|PRIMARY/);
    expect(() => repo.recordSignup(99, l1, T)).toThrow(/FOREIGN KEY/);
    expect(() => repo.recordSignup(1, 99, T)).toThrow(/FOREIGN KEY/);
  });

  it("clearAllTables xoá invite_signup", () => {
    const l1 = repo.add(base);
    repo.recordSignup(member("u1"), l1, T);
    clearAllTables(db);
    expect(repo.signupCounts().size).toBe(0);
  });
});
