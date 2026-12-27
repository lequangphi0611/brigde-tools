import type { ItemRef } from "../domain/item-ref.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { parseVnDate, type VnDate } from "../../../../../shared/vn-date.ts";
import { SqliteTodayRepository } from "./sqlite-today-repository.ts";

const MAI = 1;
const AN = 2;
const AT = "2026-12-01T03:00:00.000Z";
const LATER = "2026-12-01T04:00:00.000Z";
const day = (raw: string): VnDate => parseVnDate(raw)!;
const D1 = day("2026-12-01");
const D2 = day("2026-12-02");
const D3 = day("2026-12-07");
const task = (id: number): ItemRef => ({ kind: "task", id });

let db: Database;
let repository: SqliteTodayRepository;

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repository = new SqliteTodayRepository(db);
});
afterEach(() => db.close());

const ids = (userId = MAI, on = D1) => repository.listItems(userId, on).map((i) => i.ref.id);
const rows = () => db.raw.prepare("SELECT * FROM todo_today_item ORDER BY user_id, day, position").all();

describe("147 SqliteTodayRepository", () => {
  it("đưa vào đứng cuối; đưa lại không đổi gì", () => {
    repository.choose(MAI, D1, task(12), AT);
    repository.choose(MAI, D1, task(3), AT);
    repository.choose(MAI, D1, task(12), LATER);
    expect(repository.listItems(MAI, D1)).toEqual([
      { day: D1, ref: task(12), position: 1, chosenAt: AT, removedAt: null },
      { day: D1, ref: task(3), position: 2, chosenAt: AT, removedAt: null },
    ]);
  });

  it("AC-17: cột ref_id ghi đúng chuỗi \"12\", nhận cả id chuỗi của issue", () => {
    repository.choose(MAI, D1, task(12), AT);
    expect(db.raw.prepare("SELECT ref_id, typeof(ref_id) AS t FROM todo_today_item").get()).toEqual({ ref_id: "12", t: "text" });
    db.raw.prepare("INSERT INTO todo_today_item (user_id, day, kind, ref_id, position, chosen_at) VALUES (1, ?, 'issue', 'I_kwDOAbc', 9, ?)").run(D1, AT);
  });

  it("bỏ ra không xoá hàng; đưa lại đứng cuối, giữ chosen_at đầu; bỏ mục không có thì không làm gì", () => {
    repository.choose(MAI, D1, task(1), AT);
    repository.choose(MAI, D1, task(2), AT);
    repository.remove(MAI, D1, task(1), LATER);
    repository.remove(MAI, D1, task(1), "2026-12-01T05:00:00.000Z");
    repository.remove(MAI, D1, task(9), LATER);
    expect(ids()).toEqual([2]);
    expect(rows()).toMatchObject([{ ref_id: "1", removed_at: LATER }, { ref_id: "2", removed_at: null }]);
    repository.choose(MAI, D1, task(1), LATER);
    expect(ids()).toEqual([2, 1]);
    expect(repository.listItems(MAI, D1)[1]).toMatchObject({ chosenAt: AT, removedAt: null, position: 3 });
    expect(rows()).toHaveLength(2);
  });

  it("đặt trước mốc và cuối; gửi lại cho cùng thứ tự", () => {
    for (const id of [1, 2, 3]) repository.choose(MAI, D1, task(id), AT);
    repository.place(MAI, D1, task(3), task(1));
    repository.place(MAI, D1, task(3), task(1));
    expect(ids()).toEqual([3, 1, 2]);
    repository.place(MAI, D1, task(3), null);
    expect(ids()).toEqual([1, 2, 3]);
  });

  it("AC-10: đặt chỗ dời cả hàng đã bỏ ra, nên mục trở lại đúng chỗ", () => {
    for (const id of [1, 2, 3]) repository.choose(MAI, D1, task(id), AT);
    repository.remove(MAI, D1, task(2), LATER);
    repository.place(MAI, D1, task(3), task(1));
    db.raw.exec("UPDATE todo_today_item SET removed_at = NULL");
    expect(ids()).toEqual([3, 1, 2]);
    expect(new Set(repository.listItems(MAI, D1).map((i) => i.position)).size).toBe(3);
  });

  it("ngày gần nhất trước hôm nay còn mục chưa bỏ ra", () => {
    expect(repository.latestDayBefore(MAI, D3)).toBeNull();
    repository.choose(MAI, D1, task(1), AT);
    repository.choose(MAI, D2, task(2), AT);
    repository.choose(MAI, D3, task(3), AT);
    repository.choose(AN, day("2026-12-05"), task(4), AT);
    expect(repository.latestDayBefore(MAI, D3)).toBe(D2);
    repository.remove(MAI, D2, task(2), LATER);
    expect(repository.latestDayBefore(MAI, D3)).toBe(D1);
    expect(repository.latestDayBefore(MAI, D1)).toBeNull();
  });

  it("mỗi người chỉ thấy, chỉ ghi mục của mình; mỗi ngày một danh sách", () => {
    repository.choose(MAI, D1, task(1), AT);
    repository.choose(MAI, D1, task(2), AT);
    repository.choose(AN, D1, task(1), AT);
    repository.choose(MAI, D2, task(1), AT);
    repository.remove(AN, D1, task(2), LATER);
    repository.place(AN, D1, task(1), null);
    expect(ids()).toEqual([1, 2]);
    expect(ids(AN)).toEqual([1]);
    expect(ids(MAI, D2)).toEqual([1]);
  });

  it("reset harness xoá cả bảng mới", () => {
    repository.choose(MAI, D1, task(1), AT);
    clearAllTables(db);
    expect(rows()).toEqual([]);
  });
});

describe("194 ngày tương lai (không migration)", () => {
  it("mục của ngày chưa tới đọc, xếp theo ngày của nó và không lẫn vào ngày trước", () => {
    repository.choose(MAI, D1, task(1), AT);
    repository.choose(MAI, D3, task(2), AT);
    repository.choose(MAI, D3, task(1), AT);
    repository.place(MAI, D3, task(1), task(2));
    expect(ids(MAI, D3)).toEqual([1, 2]);
    expect(ids()).toEqual([1]);
    expect(repository.latestDayBefore(MAI, D2)).toBe(D1);
    expect(repository.latestDayBefore(MAI, D1)).toBeNull();
    repository.remove(MAI, D3, task(1), LATER);
    expect([ids(MAI, D3), ids()]).toEqual([[2], [1]]);
  });
});
