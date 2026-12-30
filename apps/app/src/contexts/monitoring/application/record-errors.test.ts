import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import { errorCodeOf, MAX_ERROR_EVENTS_PER_DAY, type AppError } from "../domain/app-error.ts";
import { SqliteErrorLogRepository } from "../infrastructure/sqlite-error-log-repository.ts";
import { ERROR_WRITE_DELAYS_MS, MAX_PENDING_ERRORS, RecordErrors } from "./record-errors.ts";

const ALL = "2000-01-01" as VnDate;
const FAILED: AppError = { userId: 1, tool: "todo", kind: "system", code: "internal", source: "POST /api/todo/stickies" };

let db: Database;
let errors: SqliteErrorLogRepository;
let unitOfWork: SqliteUnitOfWork;
let clock: ControllableClock;
let lines: string[];
/** Hẹn giờ đang chờ; `fire` chạy cái đang chờ. */
let timers: { fn: () => void; delayMs: number }[];
const recorder = (): RecordErrors =>
  new RecordErrors({
    errors,
    unitOfWork,
    clock,
    log: (l) => lines.push(l),
    sqliteCodeOf: (e) => (e as { errcode?: number }).errcode,
    schedule: (fn, delayMs) => {
      const timer = { fn, delayMs };
      timers.push(timer);
      return () => void (timers = timers.filter((t) => t !== timer));
    },
  });
const fire = (): void => {
  const [timer] = timers.splice(0, 1);
  timer!.fn();
};
const at = (record: RecordErrors, time: string, error: AppError = FAILED): void => {
  clock.set(time);
  record.record(error);
};
const events = () => errors.eventsSince(ALL).map((e) => [e.firstAt.slice(0, 16), e.lastAt.slice(0, 16), e.count]);

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  errors = new SqliteErrorLogRepository(db);
  unitOfWork = new SqliteUnitOfWork(db);
  clock = new ControllableClock();
  lines = [];
  timers = [];
});

describe("RecordErrors (221)", () => {
  it("ghi sau một giây, đủ người, tool, loại, mã, chỗ; lỗi của việc nền không có người", () => {
    const record = recorder();
    at(record, "2026-12-01T03:00:00Z");
    record.record({ userId: null, tool: "translator", kind: "external", code: "github_failed:network", source: "poll" });
    expect(errors.eventsSince(ALL)).toEqual([]);
    expect(timers.map((t) => t.delayMs)).toEqual([ERROR_WRITE_DELAYS_MS[0]]);
    fire();
    const when = { day: "2026-12-01", firstAt: "2026-12-01T03:00:00.000Z", lastAt: "2026-12-01T03:00:00.000Z", count: 1 };
    expect(errors.eventsSince(ALL)).toEqual([
      { userId: null, tool: "translator", kind: "external", code: "github_failed:network", source: "poll", ...when },
      { ...FAILED, ...when },
    ]);
    expect(errors.daysSince(ALL)).toEqual([
      { day: "2026-12-01", userId: null, tool: "translator", kind: "external", code: "github_failed:network", count: 1 },
      { day: "2026-12-01", userId: 1, tool: "todo", kind: "system", code: "internal", count: 1 },
    ]);
    expect(timers).toEqual([]);
  });

  it("AC-6 lặp lại trong 10 phút kể từ lần trước thì gộp, dù nằm ở hai lần ghi khác nhau", () => {
    const record = recorder();
    at(record, "2026-12-01T03:00:00Z");
    at(record, "2026-12-01T03:09:00Z");
    record.flush();
    at(record, "2026-12-01T03:18:00Z");
    record.flush();
    expect(events()).toEqual([["2026-12-01T03:00", "2026-12-01T03:18", 3]]);
    at(record, "2026-12-01T03:28:01Z");
    record.flush();
    expect(events()).toEqual([["2026-12-01T03:28", "2026-12-01T03:28", 1], ["2026-12-01T03:00", "2026-12-01T03:18", 3]]);
    expect(errors.daysSince(ALL).map((d) => d.count)).toEqual([4]);
  });

  it("AC-6 cách hơn 10 phút trong cùng một lần ghi, hay sang ngày VN mới, thì là dòng mới", () => {
    const record = recorder();
    at(record, "2026-12-01T16:40:00Z");
    at(record, "2026-12-01T16:55:00Z"); // 23:55 giờ VN
    at(record, "2026-12-01T17:01:00Z"); // 00:01 hôm sau
    record.flush();
    expect(errors.eventsSince(ALL).map((e) => [e.day, e.count])).toEqual([["2026-12-02", 1], ["2026-12-01", 1], ["2026-12-01", 1]]);
    expect(errors.daysSince(ALL).map((d) => [d.day, d.count])).toEqual([["2026-12-02", 1], ["2026-12-01", 2]]);
  });

  it("đồng hồ máy bị chỉnh lùi: lần cuối không lùi theo", () => {
    const record = recorder();
    at(record, "2026-12-01T03:05:00Z");
    at(record, "2026-12-01T03:00:00Z");
    record.flush();
    at(record, "2026-12-01T03:01:00Z");
    record.flush();
    expect(events()).toEqual([["2026-12-01T03:05", "2026-12-01T03:05", 3]]);
  });

  it("AC-6 khác người, tool, loại, mã hoặc chỗ thì không gộp", () => {
    const record = recorder();
    for (const over of [{}, { userId: 2 }, { userId: null }, { tool: "translator" }, { kind: "input" as const }, { code: "internal:x" }, { source: "poll" }]) record.record({ ...FAILED, ...over });
    record.flush();
    expect(errors.eventsSince(ALL).map((e) => e.count)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("AC-7 lần ghi đầu tiên của ngày xoá chi tiết quá 30 ngày và số đếm quá 365 ngày", () => {
    const old = { ...FAILED, firstAt: "2026-01-01T00:00:00.000Z", lastAt: "2026-01-01T00:00:00.000Z", count: 1 };
    for (const day of ["2026-11-01", "2026-10-31"] as VnDate[]) errors.addEvent({ ...old, day });
    for (const day of ["2025-12-01", "2025-11-30"] as VnDate[]) errors.addCount(day, FAILED, 1);
    const record = recorder();
    at(record, "2026-12-01T03:00:00Z");
    record.flush();
    expect(errors.eventsSince(ALL).map((e) => e.day).sort()).toEqual(["2026-11-01", "2026-12-01"]);
    expect(errors.daysSince(ALL).map((d) => d.day)).toEqual(["2026-12-01", "2025-12-01"]);
  });

  it("AC-8 DB hỏng: không ném, thử lại thưa dần, một dòng log; ghi được lại thì đúng giờ đã xảy ra", () => {
    const record = recorder();
    db.raw.exec("ALTER TABLE error_day RENAME TO hidden");
    at(record, "2026-12-01T03:00:00Z");
    const delays: number[] = [];
    for (let i = 0; i < 5; i++) {
      delays.push(timers[0]!.delayMs);
      fire();
    }
    expect(delays).toEqual([1_000, 5_000, 30_000, 60_000, 60_000]);
    expect(lines).toEqual(["[errors] FAIL sqlite=1"]);
    db.raw.exec("ALTER TABLE hidden RENAME TO error_day");
    clock.set("2026-12-01T04:00:00Z");
    fire();
    expect(events()).toEqual([["2026-12-01T03:00", "2026-12-01T03:00", 1]]);
    expect(timers).toEqual([]);
    record.record(FAILED);
    expect(timers[0]!.delayMs).toBe(1_000);
  });

  it("AC-8 báo được từ trong transaction của việc khác, kể cả khi transaction đó bị huỷ", () => {
    const record = recorder();
    expect(() =>
      unitOfWork.run(() => {
        record.record(FAILED);
        throw new Error("huỷ");
      }),
    ).toThrow("huỷ");
    fire();
    expect(errors.eventsSince(ALL)).toHaveLength(1);
  });

  it("AC-8 RAM có trần: quá số dòng chờ thì bỏ bớt và nói đã bỏ bao nhiêu; lỗi đang chờ vẫn cộng được", () => {
    const record = recorder();
    for (let i = 0; i < MAX_PENDING_ERRORS + 3; i++) record.record({ ...FAILED, userId: i + 1 });
    record.record(FAILED);
    record.flush();
    expect(errors.daysSince(ALL)).toHaveLength(MAX_PENDING_ERRORS);
    expect(errors.daysSince(ALL)[0]).toMatchObject({ userId: 1, count: 2 });
    expect(lines).toEqual(["[errors] DROPPED count=3"]);
  });

  it("AC-9 quá trần của một người thì chỉ cộng số đếm và dòng đang mở; người khác vẫn ghi đủ", () => {
    const record = recorder();
    for (let i = 0; i < MAX_ERROR_EVENTS_PER_DAY; i++) record.record({ ...FAILED, source: `s${i}` });
    record.record({ ...FAILED, source: "dòng thứ 301" });
    record.record({ ...FAILED, userId: 2 });
    record.flush();
    record.record({ ...FAILED, source: "s0" });
    record.flush();
    const rows = errors.eventsSince(ALL);
    expect(rows.filter((e) => e.userId === 1)).toHaveLength(MAX_ERROR_EVENTS_PER_DAY);
    expect(rows.find((e) => e.source === "s0")?.count).toBe(2);
    expect(rows.filter((e) => e.userId === 2)).toHaveLength(1);
    expect(errors.daysSince(ALL).map((d) => [d.userId, d.count])).toEqual([[1, MAX_ERROR_EVENTS_PER_DAY + 2], [2, 1]]);
  });

  it("AC-10 tắt app thì ghi nốt; sau đó không nhận và không hẹn giờ nữa, kể cả khi ghi hỏng", () => {
    const record = recorder();
    record.record(FAILED);
    record.stop();
    record.record(FAILED);
    expect(events()).toHaveLength(1);
    expect(timers).toEqual([]);

    const broken = recorder();
    broken.record(FAILED);
    db.raw.exec("DROP TABLE error_day");
    broken.stop();
    expect(timers).toEqual([]);
  });
});

describe("errorCodeOf (221)", () => {
  it("chỉ giữ thứ đúng dạng mã, nên nội dung không lọt vào", () => {
    expect(errorCodeOf("jira_failed", "http_503")).toBe("jira_failed:http_503");
    expect(errorCodeOf("internal")).toBe("internal");
    expect(errorCodeOf("jira_failed", "Issue ABC-1 không tồn tại")).toBe("jira_failed");
    expect(errorCodeOf("Không lưu được", "timeout")).toBe("unknown:timeout");
    expect(errorCodeOf("a".repeat(61))).toBe("unknown");
  });
});
