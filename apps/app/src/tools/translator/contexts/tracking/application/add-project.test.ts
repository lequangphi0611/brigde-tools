import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { AddProject } from "./add-project.ts";

const HOST = "ghes.example";
const url = (owner: string, n: number) => `https://${HOST}/orgs/${owner}/projects/${n}`;

describe("AddProject (013b AC-5)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let add: AddProject;
  let transactions: number;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: "org:fake/1", owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:x/2", owner: "x", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: "org:old/4", owner: "old", ownerType: "org", number: 4, statusField: "S", closedStatuses: ["Z"], source: "config", addedBy: null });
    repo.markBaselined("org:old/4", "2026-11-01T00:00:00.000Z");
    repo.removeProject("org:old/4", "2026-11-02T00:00:00.000Z");
    repo.removeProject("org:x/2", "2026-11-02T00:00:00.000Z");
    transactions = 0;
    const uow = new SqliteUnitOfWork(db);
    add = new AddProject({
      repository: repo,
      unitOfWork: { run: (fn) => (transactions++, uow.run(fn)) },
      ghHost: HOST,
    });
  });

  it("thêm hàng mới: seq = max + 1, source app, chưa lấy mốc, title null", () => {
    const max = Math.max(...repo.listAllProjects().map((p) => p.seq));
    expect(add.run({ url: url("fake", 2), statusField: "Status", closedStatuses: ["完了"] })).toEqual({ kind: "added", seq: max + 1, reactivated: false });
    expect(repo.getProject("org:fake/2")).toMatchObject({ source: "app", statusField: "Status", closedStatuses: ["完了"], baselinedAt: null, removedAt: null, title: null, seq: max + 1 });
    expect(transactions).toBe(1);
  });

  it("theo dõi lại hàng đã bỏ: removedAt và baselinedAt null, source app, seq giữ, CloseRule Status + rỗng", () => {
    const before = repo.getProject("org:old/4")!;
    expect(add.run({ url: url("old", 4), statusField: null, closedStatuses: [] })).toEqual({ kind: "added", seq: before.seq, reactivated: true });
    expect(repo.getProject("org:old/4")).toMatchObject({ removedAt: null, baselinedAt: null, source: "app", seq: before.seq, statusField: "Status", closedStatuses: [] });
  });

  it("đã theo dõi (kể cả khác hoa thường) -> already_tracked, không ghi", () => {
    add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] });
    const snapshot = JSON.stringify(repo.listAllProjects());
    expect(add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] })).toMatchObject({ kind: "already_tracked", source: "app" });
    expect(add.run({ url: url("FAKE", 2), statusField: null, closedStatuses: [] })).toMatchObject({ kind: "already_tracked", source: "app" });
    expect(add.run({ url: url("fake", 1), statusField: null, closedStatuses: [] })).toEqual({ kind: "already_tracked", seq: 1, source: "config" });
    expect(JSON.stringify(repo.listAllProjects())).toBe(snapshot);
  });

  it("closedStatuses không rỗng mà statusField null -> closed_without_field; URL sai -> invalid; không ghi", () => {
    const snapshot = JSON.stringify(repo.listAllProjects());
    expect(add.run({ url: url("fake", 2), statusField: null, closedStatuses: ["Done"] })).toEqual({ kind: "invalid", reason: "closed_without_field" });
    expect(add.run({ url: "https://github.com/orgs/a/projects/1", statusField: null, closedStatuses: [] })).toEqual({ kind: "invalid", reason: "wrong_host" });
    expect(add.run({ url: "abc", statusField: null, closedStatuses: [] })).toEqual({ kind: "invalid", reason: "invalid_url" });
    expect(JSON.stringify(repo.listAllProjects())).toBe(snapshot);
  });

  it("closedStatuses khử trùng theo tên chuẩn hoá", () => {
    add.run({ url: url("fake", 2), statusField: "Status", closedStatuses: ["Done", "done ", "Closed"] });
    expect(repo.getProject("org:fake/2")?.closedStatuses).toEqual(["Done", "Closed"]);
  });

  it("không đụng issue, project_issue, job, toast", () => {
    const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    const tables = ["issue", "project_issue", "job", "toast"];
    const before = tables.map(count);
    add.run({ url: url("fake", 2), statusField: null, closedStatuses: [] });
    add.run({ url: url("old", 4), statusField: null, closedStatuses: [] });
    expect(tables.map(count)).toEqual(before);
  });
});
