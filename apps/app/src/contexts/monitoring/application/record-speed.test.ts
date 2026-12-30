import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import { MAX_BELIEVABLE_MS, type Timing } from "../domain/speed.ts";
import { SqliteSpeedRepository } from "../infrastructure/sqlite-speed-repository.ts";
import { MAX_PENDING_SPEED, RecordSpeed } from "./record-speed.ts";

const ALL = "2000-01-01" as VnDate;
const ROUTE: Timing = { kind: "request", tool: "todo", name: "GET /api/todo/board", ms: 100, outcome: "ok" };
const READING: MachineReading = { cpuPercent: 20, ramUsedBytes: 7_000, ramTotalBytes: 16_000, appRamBytes: 400, diskFreeBytes: 213, diskTotalBytes: 256, dbBytes: 30, longestStallMs: 0 };

let db: Database;
let speed: SqliteSpeedRepository;
let clock: ControllableClock;
let lines: string[];
let record: RecordSpeed;
const recorder = () => new RecordSpeed({ speed, unitOfWork: new SqliteUnitOfWork(db), clock, log: (l) => lines.push(l), sqliteCodeOf: (e) => (e as { errcode?: number }).errcode });
const at = (time: string, ...timings: Partial<Timing>[]) => {
  clock.set(time);
  for (const t of timings) record.record({ ...ROUTE, ...t });
};

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  speed = new SqliteSpeedRepository(db);
  clock = new ControllableClock();
  lines = [];
  record = recorder();
});

describe("RecordSpeed (222)", () => {
  it("AC-1 gộp theo giờ và theo ngày VN: số lần, tổng, lâu nhất, số lần chậm hơn từng mốc; chỉ ghi khi flush", () => {
    at("2026-12-01T03:10:00Z", { ms: 100.4 }, { ms: 2_000 }, { ms: 2_001 });
    at("2026-12-01T03:59:59Z", { ms: 12_000, outcome: "failed" });
    at("2026-12-01T04:00:00Z", { ms: 50 });
    expect(speed.hoursSince("")).toEqual([]);
    record.flush();
    const series = { kind: "request", tool: "todo", name: "GET /api/todo/board" };
    expect(speed.hoursSince("")).toEqual([
      { hour: "2026-12-01T04:00:00.000Z", ...series, count: 1, failed: 0, limited: 0, totalMs: 50, maxMs: 50, slower: [0, 0, 0, 0, 0] },
      { hour: "2026-12-01T03:00:00.000Z", ...series, count: 4, failed: 1, limited: 0, totalMs: 16_101, maxMs: 12_000, slower: [3, 2, 1, 1, 1] },
    ]);
    expect(speed.daysSince(ALL)).toEqual([{ day: "2026-12-01", ...series, count: 5, failed: 1, limited: 0, totalMs: 16_151, maxMs: 12_000, slower: [3, 2, 1, 1, 1] }]);
  });

  it("nhiều lần ghi trong cùng một giờ thì cộng dồn; ngày tính theo giờ VN", () => {
    at("2026-12-01T16:30:00Z", { ms: 1_500 });
    record.flush();
    at("2026-12-01T16:40:00Z", { ms: 700, outcome: "limited" });
    record.flush();
    at("2026-12-01T17:00:00Z", {});
    record.flush();
    expect(speed.hoursSince("").map((h) => [h.hour.slice(0, 13), h.count, h.limited, h.totalMs, h.maxMs])).toEqual([["2026-12-01T17", 1, 0, 100, 100], ["2026-12-01T16", 2, 1, 2_200, 1_500]]);
    expect(speed.daysSince(ALL).map((d) => [d.day, d.count])).toEqual([["2026-12-02", 1], ["2026-12-01", 2]]);
  });

  it("AC-4 việc còn đang chờ chỉ nâng số lâu nhất, không tính thêm lần nào", () => {
    const wait = { kind: "wait", tool: "translator", name: "translate" } as const;
    record.record({ ...wait, ms: 60_000, outcome: "ok" });
    record.raise(wait, 22 * 60_000);
    record.raise(wait, 5_000);
    record.raise({ ...wait, name: "khác" }, 0);
    record.flush();
    expect(speed.hoursSince("").map((h) => [h.name, h.count, h.totalMs, h.maxMs])).toEqual([["translate", 1, 60_000, 22 * 60_000]]);
  });

  it("máy ngủ giữa một request hay lần gọi: bỏ số đo đó; thời gian chờ hàng đợi thì không có trần", () => {
    at("2026-12-01T03:00:00Z", { ms: MAX_BELIEVABLE_MS + 1 }, { kind: "external", ms: 8 * 3_600_000, outcome: "failed" }, { ms: NaN }, { ms: -5 }, { kind: "wait", name: "translate", ms: 8 * 3_600_000 });
    record.flush();
    expect(speed.hoursSince("").map((h) => [h.kind, h.count])).toEqual([["wait", 1]]);
  });

  it("AC-6 máy: mỗi ngày một hàng, CPU và RAM lấy lúc cao nhất, ổ đĩa và DB lấy số mới nhất, kể cả khi ghi nhiều lần", () => {
    const read = (time: string, over: Partial<MachineReading>) => {
      clock.set(time);
      record.machine({ ...READING, ...over });
    };
    read("2026-12-01T03:00:00Z", { cpuPercent: null });
    read("2026-12-01T03:05:00Z", { cpuPercent: 34, ramUsedBytes: 7_300, appRamBytes: 400 });
    record.flush();
    read("2026-12-01T03:10:00Z", { cpuPercent: 34, ramUsedBytes: 7_100, appRamBytes: 500, diskFreeBytes: 212, dbBytes: 31 });
    record.flush();
    read("2026-12-01T03:15:00Z", { cpuPercent: null, diskFreeBytes: null, diskTotalBytes: null, dbBytes: null });
    read("2026-12-01T17:00:00Z", { cpuPercent: null });
    record.flush();
    expect(speed.machineSince(ALL)).toEqual([
      { day: "2026-12-02", cpuPeakPercent: null, cpuPeakAt: null, ramPeakBytes: 7_000, ramTotalBytes: 16_000, appRamPeakBytes: 400, diskFreeBytes: 213, diskTotalBytes: 256, dbBytes: 30, readAt: "2026-12-01T17:00:00.000Z" },
      { day: "2026-12-01", cpuPeakPercent: 34, cpuPeakAt: "2026-12-01T03:05:00.000Z", ramPeakBytes: 7_300, ramTotalBytes: 16_000, appRamPeakBytes: 500, diskFreeBytes: 212, diskTotalBytes: 256, dbBytes: 31, readAt: "2026-12-01T03:15:00.000Z" },
    ]);
  });

  it("AC-7 lần ghi đầu của ngày xoá số theo giờ quá 30 ngày, số theo ngày và số của máy quá 365 ngày", () => {
    for (const day of ["2025-11-30", "2025-12-01", "2026-10-31", "2026-11-01"]) {
      at(`${day}T03:00:00Z`, {});
      record.machine(READING);
      record.flush();
    }
    at("2026-12-01T03:00:00Z", {});
    record.flush();
    expect(speed.hoursSince("").map((h) => h.hour.slice(0, 10))).toEqual(["2026-12-01", "2026-11-01"]);
    expect(speed.daysSince(ALL).map((d) => d.day)).toEqual(["2026-12-01", "2026-11-01", "2026-10-31", "2025-12-01"]);
    expect(speed.machineSince(ALL).map((d) => d.day)).toEqual(["2026-11-01", "2026-10-31", "2025-12-01"]);
  });

  it("AC-8 ghi hỏng: không ném, giữ lại tới lần sau, một chuỗi hỏng một dòng log; ghi lại được thì không mất và không cộng đôi", () => {
    at("2026-12-01T03:00:00Z", {});
    record.machine(READING);
    db.raw.exec("ALTER TABLE machine_day RENAME TO machine_off");
    record.flush();
    record.flush();
    expect(lines).toEqual(["[speed] FAIL sqlite=1"]);
    expect(speed.hoursSince("")).toEqual([]);
    db.raw.exec("ALTER TABLE machine_off RENAME TO machine_day");
    at("2026-12-01T03:30:00Z", {});
    record.flush();
    record.flush();
    expect(speed.hoursSince("").map((h) => h.count)).toEqual([2]);
    expect(speed.machineSince(ALL)).toHaveLength(1);
  });

  it("DB hỏng lâu: bộ nhớ có trần, chuỗi đang có vẫn cộng, phần bỏ được đếm", () => {
    for (let i = 0; i < MAX_PENDING_SPEED + 3; i++) at("2026-12-01T03:00:00Z", { name: `r${i}` });
    at("2026-12-01T03:00:00Z", { name: "r0" });
    record.flush();
    expect(speed.hoursSince("")).toHaveLength(MAX_PENDING_SPEED);
    expect(speed.hoursSince("").find((h) => h.name === "r0")?.count).toBe(2);
    expect(lines).toEqual(["[speed] DROPPED count=3"]);
  });

  it("gọi được trong transaction của việc khác; đồng hồ hay log ném lỗi cũng không ảnh hưởng ai", () => {
    db.transaction(() => record.record(ROUTE));
    const broken = new RecordSpeed({ speed, unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => { throw new Error("x"); } }, log: () => { throw new Error("y"); }, sqliteCodeOf: () => undefined });
    expect(() => { broken.record(ROUTE); broken.flush(); }).not.toThrow();
    record.restart();
    record.flush();
    expect(speed.hoursSince("")).toEqual([]);
  });
});
