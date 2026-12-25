import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { parseSlackAllowedDomain } from "../domain/slack-workspace.ts";
import { SqliteAllowedWorkspaceRepository } from "./sqlite-allowed-workspace-repository.ts";

const AT = "2026-12-24T01:00:00.000Z";
const host = (raw: string) => parseSlackAllowedDomain(raw)!;

let db: Database;
let repository: SqliteAllowedWorkspaceRepository;

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repository = new SqliteAllowedWorkspaceRepository(db);
});
afterEach(() => db.close());

describe("173 SqliteAllowedWorkspaceRepository", () => {
  it("thêm, liệt kê theo thứ tự thêm", () => {
    expect(repository.list()).toEqual([]);
    expect(repository.add({ name: "Dự án B", host: host("b"), addedAt: AT }, 1)).toBe(1);
    expect(repository.add({ name: "Dự án A", host: host("a"), addedAt: AT }, 1)).toBe(2);
    expect(repository.list()).toEqual([
      { id: 1, name: "Dự án B", host: "b.slack.com", addedAt: AT },
      { id: 2, name: "Dự án A", host: "a.slack.com", addedAt: AT },
    ]);
  });

  it("AC-4 xoá đúng một dòng; id đã xoá không được cấp lại", () => {
    repository.add({ name: "A", host: host("a"), addedAt: AT }, 1);
    repository.add({ name: "B", host: host("b"), addedAt: AT }, 1);
    expect(repository.remove(2)).toBe(true);
    expect(repository.remove(2)).toBe(false);
    expect(repository.list().map((w) => w.id)).toEqual([1]);
    expect(repository.add({ name: "B", host: host("b"), addedAt: AT }, 1)).toBe(3);
  });

  it("host trùng bị DB từ chối", () => {
    repository.add({ name: "A", host: host("a"), addedAt: AT }, 1);
    expect(() => repository.add({ name: "B", host: host("a"), addedAt: AT }, 1)).toThrow();
  });
});
