import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { LoggedWorklogRecord } from "../application/logged-worklog-repository.port.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin } from "../domain/worklog-draft.ts";
import { SqliteLoggedWorklogRepository } from "./sqlite-logged-worklog-repository.ts";

const T0 = "2026-12-11T03:00:00.000Z";
const T1 = "2026-12-11T03:00:05.000Z";
const DAY = "2026-12-11" as VnDate;
const ORIGIN: AiOrigin = {
  userText: "sáng sửa form",
  aiEntry: { date: DAY, logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" },
  ruleSetId: 1,
  ruleVersion: 2,
  model: "m",
  at: T0,
};
const record = (batchId: number, over: Partial<LoggedWorklogRecord> = {}): LoggedWorklogRecord => ({
  ownerUserId: 7,
  batchId,
  draftEntryId: 1,
  date: DAY,
  issueKey: "SM-1",
  jiraWorklogId: "700001",
  started: "2026-12-11T09:00:00.000+0700",
  timeSpentSeconds: 5400,
  comment: "Sửa form sao-mai/web#12",
  workRef: "sao-mai/web#12",
  ticketSource: "rules",
  ruleSetId: 1,
  ruleVersion: 2,
  aiOrigin: ORIGIN,
  verify: [],
  loggedAt: T1,
  ...over,
});

describe("096 SqliteLoggedWorklogRepository (D-10, AC-12)", () => {
  let db: Database;
  let repo: SqliteLoggedWorklogRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteLoggedWorklogRepository(db);
  });

  it("startBatch → id tăng; recordLogged đọc lại đủ trường kể cả aiOrigin nguyên văn và verify; finishBatch ghi số đếm", () => {
    const b = repo.startBatch(7, T0, "manual");
    expect(repo.batchesOf(7)).toEqual([{ id: b, ownerUserId: 7, trigger: "manual", startedAt: T0, counts: null }]);
    repo.recordLogged(record(b));
    repo.recordLogged(record(b, { draftEntryId: 2, jiraWorklogId: "700002", aiOrigin: null, ticketSource: null, workRef: null, ruleSetId: null, ruleVersion: null, verify: ["day", "author"] }));
    expect(repo.loggedEntriesOf(7)).toEqual([record(b), record(b, { draftEntryId: 2, jiraWorklogId: "700002", aiOrigin: null, ticketSource: null, workRef: null, ruleSetId: null, ruleVersion: null, verify: ["day", "author"] })]);
    const counts = { finishedAt: T1, lines: 3, logged: 2, failed: 0, uncertain: 1, notAttempted: 0, stopped: "uncertain" as const, verifyWarnings: 1, aiLines: 1, keptTicket: 1, g2Seconds: 5 };
    repo.finishBatch(b, counts);
    expect(repo.batchesOf(7)).toEqual([{ id: b, ownerUserId: 7, trigger: "manual", startedAt: T0, counts }]);
    expect(repo.startBatch(7, T1, "manual")).toBe(b + 1);
  });

  it("chỉ của chủ", () => {
    const b = repo.startBatch(7, T0, "manual");
    repo.recordLogged(record(b));
    expect(repo.loggedEntriesOf(8)).toEqual([]);
    expect(repo.batchesOf(8)).toEqual([]);
  });

  it("ai_origin hỏng → StorageError corrupt", () => {
    const b = repo.startBatch(7, T0, "manual");
    repo.recordLogged(record(b));
    db.raw.prepare("UPDATE worklog_logged_entry SET ai_origin = '{\"x\":1}'").run();
    expect(() => repo.loggedEntriesOf(7)).toThrow(StorageError);
  });

  it("clearAllTables làm rỗng hai bảng, id về 1", () => {
    repo.recordLogged(record(repo.startBatch(7, T0, "manual")));
    clearAllTables(db);
    expect(repo.batchesOf(7)).toEqual([]);
    expect(repo.loggedEntriesOf(7)).toEqual([]);
    expect(repo.startBatch(7, T0, "manual")).toBe(1);
  });
});

describe("097 SqliteLoggedWorklogRepository.commentsOf (D-3, AC-7)", () => {
  let repo: SqliteLoggedWorklogRepository;
  beforeEach(() => {
    repo = new SqliteLoggedWorklogRepository(openAppStorage({ path: ":memory:" }));
  });

  it("chỉ trả comment của id thuộc chính người đó; id không có → không có mục; danh sách rỗng → rỗng", () => {
    const b7 = repo.startBatch(7, T0, "manual");
    repo.recordLogged(record(b7));
    repo.recordLogged(record(b7, { draftEntryId: 2, jiraWorklogId: "700002", comment: "Review sao-mai/web#13" }));
    const b8 = repo.startBatch(8, T0, "manual");
    repo.recordLogged(record(b8, { ownerUserId: 8, jiraWorklogId: "700003", comment: "của an" }));
    expect(repo.commentsOf(7, ["700001", "700002", "700003", "999"])).toEqual(
      new Map([
        ["700001", "Sửa form sao-mai/web#12"],
        ["700002", "Review sao-mai/web#13"],
      ]),
    );
    expect(repo.commentsOf(8, ["700001", "700003"])).toEqual(new Map([["700003", "của an"]]));
    expect(repo.commentsOf(7, [])).toEqual(new Map());
  });

  it("tối đa 200 id mỗi lần: vượt → chỉ 200 id đầu (id trùng gộp lại)", () => {
    const b = repo.startBatch(7, T0, "manual");
    repo.recordLogged(record(b, { jiraWorklogId: "last" }));
    const many = Array.from({ length: 200 }, (_, i) => `x${i}`);
    expect(repo.commentsOf(7, [...many, "last"]).size).toBe(0);
    expect(repo.commentsOf(7, ["last", ...many]).get("last")).toBe("Sửa form sao-mai/web#12");
    expect(repo.commentsOf(7, [...Array.from({ length: 150 }, () => "x"), "last"]).get("last")).toBe("Sửa form sao-mai/web#12");
  });
});
