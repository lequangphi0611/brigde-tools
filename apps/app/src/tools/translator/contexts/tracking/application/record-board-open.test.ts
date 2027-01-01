import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteBoardOpenLog } from "../infrastructure/sqlite-board-open-log.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { BOARD_OPEN_FAILED_LINE, RecordBoardOpen } from "./record-board-open.ts";

const ALL: ProjectScope = { kind: "all" };
const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
const [P1, P2, P3] = ["org:acme/1", "org:acme/2", "org:acme/3"] as const;
const T = "2026-12-01T03:00:00.000Z";

let db: ReturnType<typeof openAppStorage>;
let tracking: SqliteTrackingRepository;
let clock: ControllableClock;
let lines: string[];
let record: RecordBoardOpen;
const marks = () => (db.raw.prepare("SELECT project_id p, day FROM project_open_day ORDER BY day, p").all() as { p: string; day: string }[]).map((r) => `${r.day} ${r.p}`);
const issueOn = (id: string, ...boards: [string, boolean][]) => {
  tracking.saveIssue({ id, projectId: boards[0]![0], ghUpdatedAt: T, closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
  for (const [projectId, onBoard] of boards) tracking.saveProjectIssue({ projectId, issueId: id, closed: false, onBoard });
};

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  for (const number of [1, 2, 3]) tracking.ensureProject({ id: `org:acme/${number}`, owner: "acme", ownerType: "org", number });
  clock = new ControllableClock();
  clock.set(T);
  lines = [];
  record = new RecordBoardOpen({ repository: tracking, opens: new SqliteBoardOpenLog(db), unitOfWork: new SqliteUnitOfWork(db), clock, log: (l) => lines.push(l) });
});

describe("RecordBoardOpen (228)", () => {
  it("AC-4 board đang xem của người mở; chưa chọn thì board đầu tiên họ xem được", () => {
    record.execute("user:1", only(P2, P3), { board: "viewing" });
    expect(marks()).toEqual([`2026-12-01 ${P2}`]);
    tracking.saveViewingProject("user:2", P3, T);
    record.execute("user:2", ALL, { board: "viewing" });
    expect(marks()).toEqual([`2026-12-01 ${P2}`, `2026-12-01 ${P3}`]);
  });

  it("AC-4 board theo số; mở nhiều lần, nhiều người vẫn một dấu mỗi ngày VN", () => {
    record.execute("user:1", ALL, { board: 2 });
    record.execute("user:2", ALL, { board: 2 });
    clock.set("2026-12-01T16:59:00.000Z");
    record.execute("user:1", ALL, { board: 2 });
    clock.set("2026-12-01T17:00:00.000Z");
    record.execute("user:1", ALL, { board: 2 });
    expect(marks()).toEqual([`2026-12-01 ${P2}`, `2026-12-02 ${P2}`]);
  });

  it("AC-4, AC-5 issue: mọi board đang theo dõi còn issue đó mà người mở xem được", () => {
    issueOn("A", [P1, true], [P2, true], [P3, false]);
    record.execute("user:1", only(P1, P3), { issue: "A" });
    expect(marks()).toEqual([`2026-12-01 ${P1}`]);
    record.execute("user:1", ALL, { issue: "A", board: 3 });
    expect(marks()).toEqual([P1, P2, P3].map((p) => `2026-12-01 ${p}`));
  });

  it("AC-5 ngoài phạm vi, đã gỡ, không có thật: không có dấu, không log", () => {
    issueOn("A", [P2, true]);
    record.execute("user:1", only(P1), { board: 2, issue: "A" });
    record.execute("user:1", only(), { board: "viewing" });
    tracking.markProjectRemoved(P2, T);
    record.execute("user:1", ALL, { board: 2, issue: "A" });
    record.execute("user:1", ALL, { board: 99, issue: "khong-co" });
    expect([marks(), lines]).toEqual([[], []]);
  });

  it("AC-4 giữ 365 ngày: dấu đầu tiên của một board trong ngày mới thì xoá dấu cũ hơn", () => {
    const opens = new SqliteBoardOpenLog(db);
    for (const day of ["2025-11-30", "2025-12-01"]) opens.mark(P1, day as never);
    record.execute("user:1", ALL, { board: 99 });
    expect(marks()).toHaveLength(2);
    record.execute("user:1", ALL, { board: 2 });
    expect(marks()).toEqual([`2025-12-01 ${P1}`, `2026-12-01 ${P2}`]);
  });

  it("AC-5 không ghi được: không ném, một dòng log cho cả chuỗi hỏng", () => {
    db.raw.exec("ALTER TABLE project_open_day RENAME TO tam");
    for (let i = 0; i < 3; i++) record.execute("user:1", ALL, { board: 1 });
    expect(lines).toEqual([BOARD_OPEN_FAILED_LINE]);
    db.raw.exec("ALTER TABLE tam RENAME TO project_open_day");
    record.execute("user:1", ALL, { board: 1 });
    db.raw.exec("DROP TABLE project_open_day");
    record.execute("user:1", ALL, { board: 1 });
    expect(lines).toHaveLength(2);
  });
});
