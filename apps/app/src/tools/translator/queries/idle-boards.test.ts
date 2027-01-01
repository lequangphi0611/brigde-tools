import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";
import { SqliteBoardOpenLog } from "../contexts/tracking/infrastructure/sqlite-board-open-log.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { IdleBoardsQuery } from "./idle-boards.ts";

const TODAY = "2026-12-30" as VnDate;
const NOW = "2026-12-30T03:00:00.000Z";
const ago = (n: number): VnDate => addVnDays(TODAY, -n);
const instant = (n: number): string => `${ago(n)}T03:00:00.000Z`;
const P = (n: number): string => `org:acme/${n}`;

let db: ReturnType<typeof openAppStorage>;
let tracking: SqliteTrackingRepository;
let opens: SqliteBoardOpenLog;
let jobs: SqliteTranslationJobRepository;
let members: Map<string, number[]>;
let query: IdleBoardsQuery;
let clock: ControllableClock;

/** Board theo dõi từ 200 ngày trước. */
const board = (number: number, opened: number | null, source: "config" | "app" = "app") => {
  tracking.insertProject({ id: P(number), owner: "acme", ownerType: "org", number, statusField: "Status", closedStatuses: [], source, addedBy: null });
  tracking.setProjectTitle(P(number), `Board ${number}`);
  tracking.markBaselined(P(number), instant(200));
  if (opened !== null) opens.mark(P(number), ago(opened));
};
const issue = (id: string, body: string, ...boards: (number | [number, boolean])[]) => {
  const on = boards.map((b): [number, boolean] => (typeof b === "number" ? [b, true] : b));
  tracking.saveIssue({ id, projectId: P(on[0]![0]), ghUpdatedAt: NOW, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: "https://h/1", assignees: [] });
  tracking.upsertContents(id, [{ id: `body:${id}`, kind: "body", ghId: null, author: null, text: body, hash: "h", ghCreatedAt: null, ghUpdatedAt: NOW, mentions: [] } as never]);
  for (const [n, onBoard] of on) tracking.saveProjectIssue({ projectId: P(n), issueId: id, closed: false, onBoard });
};
const translated = (issueId: string, n: number, text: string, daysAgo: number, model: string | null = "m") =>
  db.raw.prepare("INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES (?, ?, 'h', ?, ?, ?)").run(`c${n}:${issueId}`, issueId, text, model, instant(daysAgo));
const job = (issueId: string, at = instant(0)) => jobs.enqueue({ projectId: P(1), issueId, contentIds: [`body:${issueId}`], reason: "new_issue", occurredAt: at });

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  opens = new SqliteBoardOpenLog(db);
  jobs = new SqliteTranslationJobRepository(db);
  members = new Map();
  clock = new ControllableClock();
  clock.set(NOW);
  const names = new Map([[1, "an"], [2, "Binh"], [3, "chi"]]);
  query = new IdleBoardsQuery({
    tracking, opens, jobs, unitOfWork: new SqliteUnitOfWork(db), clock,
    audience: {
      audienceOf: (ids) => new Map(ids.flatMap((id) => (members.has(id) ? [[id, { memberIds: members.get(id)!, activeInviteCount: 0 }] as const] : []))),
      usernamesOf: (ids) => new Map(ids.flatMap((id) => (names.has(id) ? [[id, names.get(id)!] as const] : []))),
    },
  });
});

describe("IdleBoardsQuery.list (228 AC-6)", () => {
  it("ngày theo giờ VN, không theo UTC", () => {
    board(1, 60);
    board(2, null);
    db.raw.prepare("UPDATE tracked_project SET baselined_at = ? WHERE id = ?").run(`${ago(31)}T17:00:00.000Z`, P(2));
    const idleOf2 = () => query.list().idle.find((b) => b.seq === 2)?.idleDays;
    expect(idleOf2()).toBe(30);
    clock.set(`${ago(1)}T16:59:00.000Z`);
    expect(idleOf2()).toBeUndefined();
    clock.set(`${ago(1)}T17:00:00.000Z`);
    expect(idleOf2()).toBe(30);
  });

  it("từ 30 ngày không ai mở thì nêu, lâu nhất trước; board đã gỡ thì không", () => {
    board(1, 29);
    board(2, 34);
    board(3, 30, "config");
    board(4, null);
    board(5, 60);
    tracking.markProjectRemoved(P(5), NOW);
    const common = { owner: "acme", removable: true };
    expect(query.list()).toEqual({
      countedSince: ago(60), idleAfterDays: 30,
      idle: [
        { ...common, seq: 4, title: "Board 4", number: 4, lastOpenedOn: null, idleDays: 60 },
        { ...common, seq: 2, title: "Board 2", number: 2, lastOpenedOn: ago(34), idleDays: 34 },
        { ...common, seq: 3, title: "Board 3", number: 3, removable: false, lastOpenedOn: ago(30), idleDays: 30 },
      ],
    });
  });

  it("cùng số ngày thì theo số hiệu board", () => {
    board(1, 40);
    board(2, null);
    board(3, 40);
    expect(query.list().idle.map((b) => b.seq)).toEqual([1, 2, 3]);
  });

  it("chưa đếm đủ 30 ngày, hoặc chưa đếm được gì thì trống", () => {
    board(1, null);
    expect(query.list()).toEqual({ countedSince: null, idleAfterDays: 30, idle: [] });
    board(2, 20);
    expect(query.list()).toEqual({ countedSince: ago(20), idleAfterDays: 30, idle: [] });
  });

  it("board mới quét lần đầu thì đếm từ ngày đó", () => {
    board(1, 90);
    board(2, 80);
    tracking.markBaselined(P(2), instant(10));
    expect(query.list().idle.map((b) => b.seq)).toEqual([1]);
  });
});

describe("IdleBoardsQuery.withCosts (228 AC-7)", () => {
  it("chỉ tính issue không nằm trên board khác đang theo dõi; cỡ chữ theo byte; bản dịch 30 ngày do AI làm; tên member", () => {
    board(1, 0);
    board(2, 34);
    board(3, 90);
    tracking.markProjectRemoved(P(3), NOW);
    issue("A", "日本", 2); // 6 byte
    issue("B", "abcd", 2, 3); // board 3 đã gỡ
    issue("C", "x".repeat(50), 2, 1);
    issue("D", "ab", [2, false]); // đã rời board, chỉ còn thuộc board 2
    issue("E", "x".repeat(70), 1);
    translated("A", 1, "Nhật", 3); // 6 byte
    translated("A", 2, "a", 30);
    translated("B", 1, "ab", 31);
    translated("B", 2, "abc", 1, null);
    translated("C", 1, "x".repeat(90), 1);
    members.set(P(2), [3, 2, 1, 9]);
    expect(query.withCosts()).toEqual({
      countedSince: ago(90), idleAfterDays: 30,
      idle: [{ seq: 2, title: "Board 2", owner: "acme", number: 2, removable: true, lastOpenedOn: ago(34), idleDays: 34, issues: 3, bytes: 6 + 4 + 2 + 6 + 1 + 2 + 3, translations: 2, members: ["an", "Binh", "chi"] }],
      paused: [],
    });
  });

  it("board trống, không ai có quyền xem", () => {
    board(1, 34);
    expect(query.withCosts().idle).toMatchObject([{ issues: 0, bytes: 0, translations: 0, members: [] }]);
  });

  it("nhiều hơn một lô 500 issue vẫn cộng đủ", () => {
    board(1, 34);
    new SqliteUnitOfWork(db).run(() => {
      for (let i = 0; i < 501; i++) {
        issue(`I${i}`, "abc", 1);
        translated(`I${i}`, 1, "ab", 1);
      }
    });
    expect(query.withCosts().idle).toMatchObject([{ issues: 501, bytes: 501 * 5, translations: 501 }]);
  });
});

describe("IdleBoardsQuery.waiting (228 AC-9)", () => {
  it("job của issue chỉ nằm trên board không ai mở; mỗi job tính một board; chỉ job chạy được ngay", () => {
    board(1, 0);
    board(2, 34);
    board(3, 50);
    board(4, 45);
    issue("A", "a", 2);
    issue("B", "b", 2, 3);
    issue("C", "c", 2, 1);
    issue("D", "d", 3);
    issue("E", "e", 2, [1, false]);
    issue("F", "f", 1);
    issue("G", "g", 2);
    issue("H", "h", 2);
    for (const id of ["A", "B", "C", "D", "E", "F", "G", "H"]) job(id);
    db.raw.prepare("UPDATE job SET next_attempt_at = ? WHERE issue_id = 'G'").run("2026-12-30T03:00:01.000Z");
    db.raw.prepare("UPDATE job SET status = 'failed' WHERE issue_id = 'H'").run();
    expect(jobs.readyIssueIds(NOW)).toHaveLength(jobs.countQueued(NOW).ready);
    expect(query.waiting()).toEqual([{ seq: 3, title: "Board 3", idleDays: 50, waiting: 1 }, { seq: 2, title: "Board 2", idleDays: 34, waiting: 3 }]);
  });

  it("không có board nào không ai mở thì rỗng", () => {
    board(1, 0);
    issue("A", "a", 1);
    job("A");
    expect(query.waiting()).toEqual([]);
  });
});

describe("board tạm dừng quét (018 AC-10)", () => {
  const scan = (n: number, state: "paused" | "catching_up" | "on", pausedDaysAgo: number | null, resumedDaysAgo: number | null = null, pausedBy: number | null = 2) =>
    tracking.saveBoardScan(P(n), { state, pausedAt: pausedDaysAgo === null ? null : instant(pausedDaysAgo), pausedBy: pausedDaysAgo === null ? null : pausedBy, resumedAt: resumedDaysAgo === null ? null : instant(resumedDaysAgo) });

  it("ra khỏi danh sách không ai mở; quét lại thì 30 ngày sau ngày bấm mới nêu lại", () => {
    board(1, 90);
    scan(1, "paused", 10);
    expect(query.list().idle).toEqual([]);
    scan(1, "catching_up", 40, 29);
    expect(query.list().idle).toEqual([]);
    scan(1, "catching_up", 90, 35); // GitHub hỏng lâu: board nằm ở danh sách tạm dừng, không nằm ở cả hai
    expect(query.withCosts()).toMatchObject({ idle: [], paused: [{ seq: 1 }] });
    scan(1, "on", null, 30);
    expect(query.list().idle).toMatchObject([{ seq: 1, idleDays: 30, lastOpenedOn: null }]);
  });

  it("danh sách tạm dừng: lâu nhất trước, ai dừng, đang giữ gì, ai có quyền xem", () => {
    for (const n of [1, 2, 3, 4]) board(n, 0, n === 2 ? "config" : "app");
    scan(1, "paused", 5);
    scan(2, "paused", 20, null, 99);
    scan(3, "catching_up", 9, 0);
    issue("A", "abcd", 1);
    members.set(P(1), [1]);
    const empty = { issues: 0, bytes: 0, translations: 0, members: [] };
    expect(query.withCosts()).toMatchObject({
      idle: [],
      paused: [
        { ...empty, seq: 2, title: "Board 2", owner: "acme", number: 2, removable: false, scan: { state: "paused", pausedAt: instant(20), pausedBy: null } },
        { ...empty, seq: 3, removable: true, scan: { state: "catching_up", pausedAt: instant(9), pausedBy: "Binh" } },
        { seq: 1, scan: { state: "paused", pausedAt: instant(5), pausedBy: "Binh" }, issues: 1, bytes: 4, translations: 0, members: ["an"] },
      ],
    });
  });

  it("job của issue nằm chung với board tạm dừng vẫn tính cho board không ai mở còn lại", () => {
    board(1, 90);
    board(2, 90);
    issue("A", "a", 1, 2);
    job("A");
    scan(1, "paused", 5);
    expect(query.waiting()).toMatchObject([{ seq: 2, waiting: 1 }]);
  });
});
