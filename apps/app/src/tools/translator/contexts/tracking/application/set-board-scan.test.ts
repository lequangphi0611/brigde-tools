import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SCANNING } from "../domain/board-scan.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { formatBoardScanLine } from "./projects-line.ts";
import { RemoveProject } from "./remove-project.ts";
import { SetBoardScan } from "./set-board-scan.ts";
import { SyncConfiguredProjects } from "./sync-configured-projects.ts";

const AT = ["2026-12-01T03:00:00.000Z", "2026-12-02T03:00:00.000Z", "2026-12-03T03:00:00.000Z"] as const;
const P = (n: number) => `org:fake/${n}`;
let repo: SqliteTrackingRepository;
let unitOfWork: SqliteUnitOfWork;
let bus: RecordingEventBus;
let clock: ControllableClock;
let set: SetBoardScan;
const scan = (n: number) => repo.getProject(P(n))!.scan;
const on = (n: number, id: string, onBoard = true) => {
  if (!repo.getIssue(id)) repo.saveIssue({ id, projectId: P(n), ghUpdatedAt: AT[0], closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
  repo.saveProjectIssue({ projectId: P(n), issueId: id, closed: false, onBoard });
};

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  repo = new SqliteTrackingRepository(db);
  unitOfWork = new SqliteUnitOfWork(db);
  bus = new RecordingEventBus();
  clock = new ControllableClock();
  clock.set(AT[0]);
  set = new SetBoardScan({ repository: repo, unitOfWork, publisher: bus, clock });
  for (const n of [1, 2, 3]) repo.insertProject({ id: P(n), owner: "fake", ownerType: "org", number: n, statusField: "Status", closedStatuses: [], source: n === 1 ? "config" : "app", addedBy: null });
});

describe("SetBoardScan (018)", () => {
  it("AC-1 tạm dừng mọi nguồn board; bấm lặp không đổi gì", () => {
    const paused = { state: "paused", pausedAt: AT[0], pausedBy: 7, resumedAt: null };
    expect(set.run(1, true, 7)).toEqual({ kind: "ok", seq: 1, scan: paused, changed: true });
    clock.set(AT[1]);
    expect(set.run(1, true, 8)).toEqual({ kind: "ok", seq: 1, scan: paused, changed: false });
    expect([scan(1), scan(2)]).toEqual([paused, SCANNING]);
    expect(repo.listProjects().map((p) => p.seq)).toEqual([1, 2, 3]);
    expect(bus.published).toHaveLength(1);
  });

  it("quét lại chỉ chuyển sang chờ quét bù, không phát gì; board đang quét thì không đổi", () => {
    expect(set.run(2, false, 7)).toEqual({ kind: "ok", seq: 2, scan: SCANNING, changed: false });
    set.run(2, true, 7);
    bus.reset();
    clock.set(AT[1]);
    expect(set.run(2, false, 8)).toMatchObject({ scan: { state: "catching_up", pausedAt: AT[0], pausedBy: 7, resumedAt: AT[1] }, changed: true });
    expect(set.run(2, false, 8)).toMatchObject({ changed: false });
    expect(bus.published).toEqual([]);
  });

  it("tạm dừng lúc đang chờ quét bù thì vẫn cũ từ lần dừng đầu", () => {
    set.run(2, true, 7);
    clock.set(AT[1]);
    set.run(2, false, 7);
    clock.set(AT[2]);
    expect(set.run(2, true, 8)).toMatchObject({ scan: { state: "paused", pausedAt: AT[0], pausedBy: 8 }, changed: true });
  });

  it("AC-3 chỉ nêu issue đang nằm trên board mà không board nào khác đang quét", () => {
    on(1, "A");
    on(1, "B"); on(2, "B");
    on(1, "C"); on(2, "C", false);
    on(1, "D", false);
    on(1, "E"); on(3, "E");
    set.run(3, true, 7);
    bus.reset();
    set.run(1, true, 7);
    expect(bus.published).toEqual([{ type: "BoardScanPaused", projectId: P(1), issueIds: ["A", "C", "E"], occurredAt: AT[0] }]);
  });

  it("AC-9 không có board hoặc board đã gỡ", () => {
    repo.markProjectRemoved(P(3), AT[0]);
    expect([set.run(3, true, 7), set.run(99, true, 7)]).toEqual([{ kind: "project_not_found" }, { kind: "project_not_found" }]);
    expect(bus.published).toEqual([]);
  });

  it("dòng log chỉ có số và trạng thái", () => {
    expect(formatBoardScanLine(set.run(2, true, 7), 7)).toBe("[projects] SCAN project=2 state=paused changed=1 by=7");
    expect(formatBoardScanLine(set.run(99, true, 7), 7)).toBe("[projects] SCAN NOT_FOUND by=7");
  });
});

describe("gỡ, thêm lại board đang tạm dừng (018 AC-12)", () => {
  it("gỡ từ app rồi thêm lại là board mới, đang quét", () => {
    set.run(2, true, 7);
    const remove = new RemoveProject({ repository: repo, audience: { audienceOf: () => new Map(), usernamesOf: () => new Map() }, unitOfWork, publisher: bus, clock });
    expect(remove.run(2, { userId: 7, scope: { kind: "all" } })).toMatchObject({ kind: "removed" });
    repo.reactivateProject(P(2), { statusField: "Status", closedStatuses: [], source: "app" });
    expect(scan(2)).toEqual(SCANNING);
  });

  it("bỏ khỏi file cấu hình rồi khai lại thì quét lại", () => {
    const sync = new SyncConfiguredProjects({ repository: repo, unitOfWork, clock });
    const config = { owner: "fake", ownerType: "org" as const, number: 1, statusField: "Status", closedStatuses: [] };
    set.run(1, true, 7);
    sync.run([config]);
    expect(scan(1).state).toBe("paused");
    sync.run([]);
    clock.set(AT[1]);
    sync.run([config]);
    expect(scan(1)).toMatchObject({ state: "catching_up", pausedAt: AT[0], resumedAt: AT[1] });
  });
});
