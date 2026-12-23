import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SaveClaimableStatuses } from "./save-claimable-statuses.ts";

const ALL: ProjectScope = { kind: "all" };
const P = (n: number) => `org:fake/${n}`;

describe("134 AC-4 SaveClaimableStatuses", () => {
  let repo: SqliteTrackingRepository;
  let save: SaveClaimableStatuses;
  let runs: number;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    const inner = new SqliteUnitOfWork(db);
    runs = 0;
    const unitOfWork: UnitOfWork = { run: (fn) => (runs++, inner.run(fn)) };
    for (const n of [1, 2, 3]) repo.ensureProject({ id: P(n), owner: "fake", ownerType: "org", number: n });
    repo.removeProject(P(3), "2026-12-01T00:00:00Z");
    save = new SaveClaimableStatuses({ repository: repo, unitOfWork, clock: new ControllableClock() });
  });

  it("lưu tập đã chuẩn hoá theo người xem và project, một UnitOfWork", () => {
    expect(save.save("user:1", 1, [" Todo ", "Review", "Todo"], ALL)).toEqual({ kind: "ok", seq: 1, statuses: ["Todo", "Review"] });
    expect(runs).toBe(1);
    expect(repo.getClaimableStatuses("user:1", P(1))).toEqual(["Todo", "Review"]);
    expect(repo.getClaimableStatuses("user:2", P(1))).toEqual([]);
    expect(repo.getClaimableStatuses("user:1", P(2))).toEqual([]);
  });

  it("rỗng = bỏ lựa chọn", () => {
    save.save("user:1", 1, ["Todo"], ALL);
    expect(save.save("user:1", 1, ["  "], ALL)).toEqual({ kind: "ok", seq: 1, statuses: [] });
    expect(repo.getClaimableStatuses("user:1", P(1))).toEqual([]);
  });

  it("project đã bỏ, không có hoặc ngoài phạm vi: project_not_found, không ghi", () => {
    expect(save.save("user:1", 3, ["Todo"], ALL)).toEqual({ kind: "project_not_found" });
    expect(save.save("user:1", 9, ["Todo"], ALL)).toEqual({ kind: "project_not_found" });
    expect(save.save("user:1", 2, ["Todo"], { kind: "only", projectIds: new Set([P(1)]) })).toEqual({ kind: "project_not_found" });
    expect(repo.getClaimableStatuses("user:1", P(2))).toEqual([]);
    expect(repo.getClaimableStatuses("user:1", P(3))).toEqual([]);
  });
});
