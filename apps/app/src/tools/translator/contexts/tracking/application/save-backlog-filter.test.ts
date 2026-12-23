import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { SavedBacklogFilter } from "../domain/saved-backlog-filter.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SaveBacklogFilter } from "./save-backlog-filter.ts";

const ALL: ProjectScope = { kind: "all" };
const P = (n: number) => `org:fake/${n}`;
const F = (over: Partial<SavedBacklogFilter> = {}): SavedBacklogFilter => ({ state: "open", statuses: [], labels: [], unassigned: false, claimable: false, ...over });

describe("135 AC-3 SaveBacklogFilter", () => {
  let repo: SqliteTrackingRepository;
  let save: SaveBacklogFilter;
  let runs: number;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    const inner = new SqliteUnitOfWork(db);
    runs = 0;
    const unitOfWork: UnitOfWork = { run: (fn) => (runs++, inner.run(fn)) };
    for (const n of [1, 2, 3]) repo.ensureProject({ id: P(n), owner: "fake", ownerType: "org", number: n });
    repo.removeProject(P(3), "2026-12-01T00:00:00Z");
    save = new SaveBacklogFilter({ repository: repo, unitOfWork, clock: new ControllableClock() });
  });

  it("lưu bộ lọc đã chuẩn hoá theo người xem và project, một UnitOfWork", () => {
    expect(save.save("user:1", 1, F({ labels: [" bug ", "bug"], unassigned: true }), ALL)).toEqual({ kind: "ok", seq: 1, filter: F({ labels: ["bug"], unassigned: true }) });
    expect(runs).toBe(1);
    expect(repo.getBacklogFilter("user:1", P(1))).toEqual(F({ labels: ["bug"], unassigned: true }));
    expect(repo.getBacklogFilter("user:2", P(1))).toBeNull();
    expect(repo.getBacklogFilter("user:1", P(2))).toBeNull();
  });

  it("null hoặc bộ lọc mặc định = bỏ bộ lọc đã lưu", () => {
    save.save("user:1", 1, F({ state: "all" }), ALL);
    expect(save.save("user:1", 1, F({ statuses: ["  "] }), ALL)).toEqual({ kind: "ok", seq: 1, filter: null });
    expect(repo.getBacklogFilter("user:1", P(1))).toBeNull();
    save.save("user:1", 1, F({ claimable: true }), ALL);
    expect(save.save("user:1", 1, null, ALL)).toEqual({ kind: "ok", seq: 1, filter: null });
    expect(repo.getBacklogFilter("user:1", P(1))).toBeNull();
  });

  it("project đã bỏ, không có hoặc ngoài phạm vi: project_not_found, không ghi", () => {
    expect(save.save("user:1", 3, F({ labels: ["bug"] }), ALL)).toEqual({ kind: "project_not_found" });
    expect(save.save("user:1", 9, F({ labels: ["bug"] }), ALL)).toEqual({ kind: "project_not_found" });
    expect(save.save("user:1", 2, F({ labels: ["bug"] }), { kind: "only", projectIds: new Set([P(1)]) })).toEqual({ kind: "project_not_found" });
    expect(repo.getBacklogFilter("user:1", P(2))).toBeNull();
    expect(repo.getBacklogFilter("user:1", P(3))).toBeNull();
  });
});
