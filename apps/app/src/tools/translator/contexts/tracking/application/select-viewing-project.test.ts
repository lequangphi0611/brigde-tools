import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SelectViewingProject } from "./select-viewing-project.ts";

const ALL: ProjectScope = { kind: "all" };
const P = (n: number) => `org:fake/${n}`;

describe("048 AC-3 SelectViewingProject", () => {
  let repo: SqliteTrackingRepository;
  let select: SelectViewingProject;
  let runs: number;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    const inner = new SqliteUnitOfWork(db);
    runs = 0;
    const unitOfWork: UnitOfWork = { run: (fn) => (runs++, inner.run(fn)) };
    for (const n of [1, 2, 3]) repo.ensureProject({ id: P(n), owner: "fake", ownerType: "org", number: n });
    repo.removeProject(P(3), "2026-12-01T00:00:00Z");
    select = new SelectViewingProject({ repository: repo, unitOfWork, clock: new ControllableClock() });
  });

  it("chọn project đang theo dõi: ok, lưu, một UnitOfWork", () => {
    const r = select.select("local", 2, ALL);
    expect(r).toMatchObject({ kind: "ok", project: { id: P(2), seq: 2 } });
    expect(repo.getViewingProject("local")).toBe(P(2));
    expect(runs).toBe(1);
  });

  it("seq đã bỏ hoặc không có: project_not_found, lựa chọn giữ", () => {
    select.select("local", 2, ALL);
    expect(select.select("local", 3, ALL)).toEqual({ kind: "project_not_found" });
    expect(select.select("local", 9, ALL)).toEqual({ kind: "project_not_found" });
    expect(repo.getViewingProject("local")).toBe(P(2));
  });

  it("người xem khác không đổi lựa chọn của local", () => {
    select.select("local", 2, ALL);
    select.select("u-khac", 1, ALL);
    expect(repo.getViewingProject("local")).toBe(P(2));
    expect(repo.getViewingProject("u-khac")).toBe(P(1));
  });

  it("030 AC-11: ngoài phạm vi only: project_not_found, không ghi; trong phạm vi và all: ok", () => {
    const only: ProjectScope = { kind: "only", projectIds: new Set([P(1)]) };
    expect(select.select("local", 1, only)).toMatchObject({ kind: "ok" });
    expect(select.select("local", 2, only)).toEqual({ kind: "project_not_found" });
    expect(repo.getViewingProject("local")).toBe(P(1));
    expect(select.select("local", 2, ALL)).toMatchObject({ kind: "ok" });
  });
});
