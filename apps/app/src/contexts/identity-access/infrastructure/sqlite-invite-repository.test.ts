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
