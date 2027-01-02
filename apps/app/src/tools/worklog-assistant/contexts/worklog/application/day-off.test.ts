import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { VnDate } from "../domain/vn-date.ts";
import { SqliteDayOffRepository } from "../infrastructure/sqlite-day-off-repository.ts";
import { SetDayOff } from "./day-off.ts";

const MAI = 7;
const AN = 8;

describe("SetDayOff (091 D-4, D-5, AC-17)", () => {
  let db: Database;
  let clock: ControllableClock;
  let repo: SqliteDayOffRepository;
  let setDayOff: SetDayOff;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    clock = new ControllableClock();
    clock.set("2026-12-11T03:00:00Z"); // hôm nay 11/12/2026 giờ VN, maxDate 12/12/2027
    repo = new SqliteDayOffRepository(db);
    setDayOff = new SetDayOff({ dayOffs: repo, claims: { whileChanging: (_userId, change) => change() }, unitOfWork: new SqliteUnitOfWork(db), clock });
  });
  const all = (userId: number) => repo.listBetween(userId, "2000-01-01" as VnDate, "2099-12-31" as VnDate);

  it("mark/unmark idempotent; created_at từ Clock; quá khứ, hôm nay, tương lai tới maxDate", () => {
    expect(setDayOff.mark(MAI, "2026-12-03")).toEqual({ ok: true, date: "2026-12-03", dayOff: true });
    clock.set("2026-12-11T05:00:00Z");
    expect(setDayOff.mark(MAI, "2026-12-03")).toEqual({ ok: true, date: "2026-12-03", dayOff: true });
    expect(db.raw.prepare("SELECT created_at FROM worklog_day_off").all()).toEqual([{ created_at: "2026-12-11T03:00:00.000Z" }]);
    expect(setDayOff.unmark(MAI, "2026-12-09")).toEqual({ ok: true, date: "2026-12-09", dayOff: false });
    expect(setDayOff.unmark(MAI, "2026-12-03")).toEqual({ ok: true, date: "2026-12-03", dayOff: false });
    expect(setDayOff.unmark(MAI, "2026-12-03")).toEqual({ ok: true, date: "2026-12-03", dayOff: false });
    expect(setDayOff.mark(MAI, "2026-12-11")).toMatchObject({ ok: true });
    expect(setDayOff.mark(MAI, "2027-12-10")).toEqual({ ok: true, date: "2027-12-10", dayOff: true });
    expect(all(MAI)).toEqual(["2026-12-11", "2027-12-10"]);
  });

  it("chỉ sửa ngày của userId được truyền", () => {
    setDayOff.mark(AN, "2026-12-03");
    setDayOff.unmark(MAI, "2026-12-03");
    expect([all(MAI), all(AN)]).toEqual([[], ["2026-12-03"]]);
  });

  it("T7/CN → not_a_workday; ngày sai / ngoài [2000-01-01, hôm nay + 366] → invalid_date kèm today, maxDate; không ghi", () => {
    for (const op of ["mark", "unmark"] as const) {
      expect(setDayOff[op](MAI, "2026-12-05")).toEqual({ ok: false, error: "not_a_workday" });
      expect(setDayOff[op](MAI, "2026-12-06")).toEqual({ ok: false, error: "not_a_workday" });
      for (const raw of ["2027-12-13", "1999-12-31", "2026-02-30", "x", ""]) {
        expect(setDayOff[op](MAI, raw)).toEqual({ ok: false, error: "invalid_date", today: "2026-12-11", maxDate: "2027-12-12" });
      }
    }
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_day_off").get()).toEqual({ n: 0 });
  });

  it("hôm nay theo giờ VN của Clock: maxDate dời theo nửa đêm VN", () => {
    clock.set("2026-12-11T17:00:00Z"); // 00:00 ngày 12/12 giờ VN → maxDate 13/12/2027
    expect(setDayOff.mark(MAI, "2027-12-13")).toEqual({ ok: true, date: "2027-12-13", dayOff: true });
  });
});
