import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import { SqliteSignalRepository } from "./sqlite-signal-repository.ts";

const task = (id: number): ItemRef => ({ kind: "task", id });
const DUE = "2026-12-04" as VnDate;

let db: Database;
let repo: SqliteSignalRepository;

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repo = new SqliteSignalRepository(db);
});
afterEach(() => db.close());

describe("150a SqliteSignalRepository", () => {
  it("AC-16: ghi và tìm bằng chuỗi String(id)", () => {
    repo.setImportantAt(1, task(12), "t1");
    expect(db.raw.prepare("SELECT ref_id FROM todo_signal").all()).toEqual([{ ref_id: "12" }]);
    expect(repo.find(1, task(12))).toEqual({ ref: task(12), importantAt: "t1", due: null, doingAt: null });
    expect(repo.find(1, task(13))).toBeNull();
  });

  it("AC-12: mỗi lần ghi chỉ đổi đúng một giá trị", () => {
    repo.setImportantAt(1, task(1), "t1");
    repo.setDue(1, task(1), DUE);
    expect(repo.find(1, task(1))).toEqual({ ref: task(1), importantAt: "t1", due: DUE, doingAt: null });
    repo.setImportantAt(1, task(1), null);
    expect(repo.find(1, task(1))).toEqual({ ref: task(1), importantAt: null, due: DUE, doingAt: null });
    repo.setImportantAt(1, task(1), "t2");
    repo.setDue(1, task(1), null);
    expect(repo.find(1, task(1))).toEqual({ ref: task(1), importantAt: "t2", due: null, doingAt: null });
  });

  it("AC-15: list chỉ trả hàng của người đó còn ít nhất một giá trị", () => {
    repo.setImportantAt(1, task(1), "t1");
    repo.setDue(1, task(2), DUE);
    repo.setDue(1, task(3), DUE);
    repo.setDue(1, task(3), null);
    repo.setImportantAt(2, task(4), "t1");
    expect(repo.list(1)).toEqual([
      { ref: task(1), importantAt: "t1", due: null, doingAt: null },
      { ref: task(2), importantAt: null, due: DUE, doingAt: null },
    ]);
    expect(repo.find(2, task(1))).toBeNull();
  });

  it("195 AC-12: mốc Đang làm ghi riêng một cột; hàng chỉ có mốc đó vẫn được liệt kê", () => {
    repo.setDoingAt(1, task(1), "t1");
    expect(repo.list(1)).toEqual([{ ref: task(1), importantAt: null, due: null, doingAt: "t1" }]);
    repo.setImportantAt(1, task(1), "t2");
    repo.setDue(1, task(1), DUE);
    repo.setImportantAt(1, task(1), null);
    repo.setDue(1, task(1), null);
    expect(repo.find(1, task(1))).toEqual({ ref: task(1), importantAt: null, due: null, doingAt: "t1" });
    repo.setDoingAt(1, task(1), null);
    expect(repo.list(1)).toEqual([]);
    expect(repo.list(2)).toEqual([]);
  });
});
