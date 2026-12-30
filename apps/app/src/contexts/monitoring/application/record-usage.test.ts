import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import { SqliteUsageRepository } from "../infrastructure/sqlite-usage-repository.ts";
import { RecordUsage } from "./record-usage.ts";

const ALL = "2000-01-01" as VnDate;
let db: Database;
let usage: SqliteUsageRepository;
let clock: ControllableClock;
let lines: string[];
const recorder = (): RecordUsage =>
  new RecordUsage({ usage, unitOfWork: new SqliteUnitOfWork(db), clock, log: (l) => lines.push(l), sqliteCodeOf: (e) => (e as { errcode?: number }).errcode });
const open = (userId: number, tool = "todo") => ({ userId, tool, kind: "open" }) as const;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  usage = new SqliteUsageRepository(db);
  clock = new ControllableClock();
  lines = [];
});

describe("RecordUsage (220)", () => {
  it("AC-1 cộng theo (ngày VN, người, tool), lượt mở và thao tác tách nhau", () => {
    const record = recorder();
    clock.set("2026-12-01T16:59:00Z"); // 23:59 giờ VN
    record.execute(open(1));
    record.execute(open(1));
    record.execute({ userId: 1, tool: "todo", kind: "action" });
    record.execute(open(1, "translator"));
    record.execute(open(2));
    clock.set("2026-12-01T17:00:00Z"); // 00:00 hôm sau
    record.execute(open(1));
    expect(usage.daysSince(ALL)).toEqual([
      { day: "2026-12-02", userId: 1, tool: "todo", opens: 1, actions: 0 },
      { day: "2026-12-01", userId: 1, tool: "todo", opens: 2, actions: 1 },
      { day: "2026-12-01", userId: 1, tool: "translator", opens: 1, actions: 0 },
      { day: "2026-12-01", userId: 2, tool: "todo", opens: 1, actions: 0 },
    ]);
  });

  it("AC-5 số cùng lúc cao nhất chỉ tăng, giữ giờ đạt số đó, còn nguyên khi app chạy lại", () => {
    const record = recorder();
    for (const [userId, time] of [[1, "03:00"], [2, "03:01"], [3, "03:04"]] as const) {
      clock.set(`2026-12-01T${time}:00Z`);
      record.execute(open(userId));
    }
    const peak = [{ day: "2026-12-01", users: 3, at: "2026-12-01T03:04:00.000Z" }];
    expect(usage.peaksSince(ALL)).toEqual(peak);
    clock.set("2026-12-01T03:04:30Z");
    record.execute(open(3)); // vẫn 3 người: giờ đạt số không trôi theo
    expect(usage.peaksSince(ALL)).toEqual(peak);
    clock.set("2026-12-01T05:00:00Z");
    record.execute(open(1));
    recorder().execute(open(1));
    expect(usage.peaksSince(ALL)).toEqual(peak);
  });

  it("AC-6 lượt đầu tiên của ngày xoá số quá 365 ngày, cả hai bảng; app chạy liên tục qua ngày cũng xoá", () => {
    const seed = (day: string): void => {
      usage.addUse(day as VnDate, open(9));
      usage.raisePeak({ day: day as VnDate, users: 1, at: `${day}T03:00:00.000Z` });
    };
    const kept = () => [usage.daysSince(ALL).filter((d) => d.userId === 9).map((d) => d.day), usage.peaksSince(ALL).map((p) => p.day)];
    seed("2025-11-30");
    seed("2025-12-01");
    const record = recorder();
    clock.set("2026-12-01T03:00:00Z");
    record.execute(open(1));
    expect(kept()).toEqual([["2025-12-01"], ["2026-12-01", "2025-12-01"]]);
    clock.set("2026-12-02T03:00:00Z");
    record.execute(open(1));
    expect(kept()).toEqual([[], ["2026-12-02", "2026-12-01"]]);
  });

  it("AC-7 ghi hỏng: không ném, một dòng log cho cả chuỗi hỏng, không ghi dở; ghi lại được thì lần hỏng sau in tiếp", () => {
    const record = recorder();
    record.execute(open(7));
    const raise = usage.raisePeak.bind(usage);
    usage.raisePeak = () => {
      throw Object.assign(new Error("chi tiết không được in"), { errcode: 13 });
    };
    record.execute(open(7));
    record.execute(open(7));
    expect(lines).toEqual(["[usage] FAIL sqlite=13"]);
    expect(usage.daysSince(ALL).map((d) => d.opens)).toEqual([1]);
    usage.raisePeak = raise;
    record.execute(open(7));
    expect(usage.daysSince(ALL).map((d) => d.opens)).toEqual([2]);
    usage.raisePeak = () => {
      throw new Error("x");
    };
    record.execute(open(7));
    expect(lines).toEqual(["[usage] FAIL sqlite=13", "[usage] FAIL sqlite=none"]);
  });

  it("dọn số cũ hỏng thì lượt sau trong ngày dọn lại", () => {
    usage.addUse("2020-01-01" as VnDate, open(9));
    const record = recorder();
    const remove = usage.deleteBefore.bind(usage);
    usage.deleteBefore = () => {
      throw new Error("x");
    };
    record.execute(open(1));
    usage.deleteBefore = remove;
    record.execute(open(1));
    expect(usage.daysSince(ALL).map((d) => [d.day, d.opens])).toEqual([["2026-12-01", 1]]);
  });

  it("restart: quên ai đang dùng (harness)", () => {
    const record = recorder();
    record.execute(open(1));
    record.restart();
    db.raw.exec("DELETE FROM usage_peak");
    record.execute(open(2));
    expect(usage.peaksSince(ALL).map((p) => p.users)).toEqual([1]);
  });
});
