import { expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import type { StoredIssue } from "../domain/issue.ts";
import { formatClosedSinceStartedLine, StartClosedSince } from "./start-closed-since.ts";

const P = "org:fake/1";
const T1 = "2026-12-01T00:00:00.000Z";
const T2 = "2026-12-09T00:00:00.000Z";
const row = (id: string, closed: boolean): StoredIssue => ({ id, projectId: P, ghUpdatedAt: "2026-01-01T00:00:00Z", closed, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });

it("229 AC-2: issue đã đóng từ trước, kể cả đã rời board, tính từ lần khởi động đầu; lần sau không đổi và không log", () => {
  const db = openAppStorage({ path: ":memory:" });
  const repo = new SqliteTrackingRepository(db);
  repo.ensureProject({ id: P, owner: "fake", ownerType: "org", number: 1 });
  for (const [id, closed] of [["ON", true], ["OFF", true], ["OPEN", false]] as const) {
    repo.saveIssue(row(id, closed));
    repo.saveProjectIssue({ projectId: P, issueId: id, closed, onBoard: id !== "OFF" });
  }
  const clock = new ControllableClock();
  const lines: string[] = [];
  const start = new StartClosedSince({ repository: repo, unitOfWork: new SqliteUnitOfWork(db), clock, log: (l) => lines.push(l) });
  const marks = () => ["ON", "OFF", "OPEN"].map((id) => repo.getIssue(id)?.closedSince);

  clock.set(T1);
  expect(start.run()).toBe(2);
  expect(marks()).toEqual([T1, T1, undefined]);
  clock.set(T2);
  expect(start.run()).toBe(0);
  expect(marks()).toEqual([T1, T1, undefined]);
  expect(lines).toEqual([formatClosedSinceStartedLine(2)]);
  expect(lines[0]).toBe("[tracking] CLOSED_SINCE_STARTED count=2");
  db.close();
});
