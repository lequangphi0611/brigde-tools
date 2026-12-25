import type { ItemRef } from "../domain/item-ref.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteTaskBoardRepository } from "../infrastructure/sqlite-task-board-repository.ts";
import { SqliteSignalRepository } from "../infrastructure/sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { ChooseForToday } from "./choose-for-today.ts";
import { GetBoard } from "./get-board.ts";
import { PlaceTodayItem } from "./place-today-item.ts";
import { SetStickyDeleted } from "./set-sticky-deleted.ts";
import { SetTaskDeleted } from "./set-task-deleted.ts";
import { SetTaskDone } from "./set-task-done.ts";

const MAI = 1;
const AN = 2;
/** 10:00 giờ VN. */
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";

let db: Database;
let now: Date;
let clockReads: number;
let getBoard: GetBoard;
let addSticky: AddSticky;
let addTask: AddTask;
let setDone: SetTaskDone;
let setTaskDeleted: SetTaskDeleted;
let setStickyDeleted: SetStickyDeleted;
let chooseForToday: ChooseForToday;
let placeToday: PlaceTodayItem;

let seq = 0;
const key = () => (++seq).toString(16).padStart(32, "0");

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  now = new Date("2026-12-01T03:00:00.000Z");
  clockReads = 0;
  const deps = {
    repository: new SqliteTaskBoardRepository(db),
    todayRepository: new SqliteTodayRepository(db),
    signalRepository: new SqliteSignalRepository(db),
    unitOfWork: new SqliteUnitOfWork(db),
    clock: { now: () => (clockReads++, now) },
  };
  getBoard = new GetBoard(deps);
  addSticky = new AddSticky(deps);
  addTask = new AddTask(deps);
  setDone = new SetTaskDone(deps);
  setTaskDeleted = new SetTaskDeleted(deps);
  setStickyDeleted = new SetStickyDeleted(deps);
  chooseForToday = new ChooseForToday(deps);
  placeToday = new PlaceTodayItem(deps);
});
afterEach(() => db.close());

function stickyId(userId = MAI, name = "S"): number {
  const out = addSticky.add(userId, { name, color: 1, clientKey: key() });
  if (!out.ok) throw new Error(out.error);
  return out.sticky.id;
}
function taskId(sticky: number, userId = MAI): number {
  const out = addTask.add(userId, sticky, { title: "việc", clientKey: key() });
  if (!out.ok) throw new Error(out.error);
  return out.task.id;
}
const tasks = (n: number, sticky = stickyId()) => Array.from({ length: n }, () => taskId(sticky));
const ref = (id: number): ItemRef => ({ kind: "task", id });
const choose = (id: number, chosen = true, day = DAY1, userId = MAI) => chooseForToday.choose(userId, { day, ref: ref(id), chosen });
const place = (id: number, before: number | null, day = DAY1, userId = MAI) => placeToday.place(userId, { day, ref: ref(id), before: before === null ? null : ref(before) });
const today = (userId = MAI) => getBoard.get(userId).today;
const ids = (userId = MAI) => today(userId).items.map((r) => r.id);
const at = (day: string, time = "10:00") => void (now = new Date(`${day}T${time}:00+07:00`));

describe("147 ChooseForToday", () => {
  it("AC-1, AC-3: đưa vào đứng cuối, bỏ ra, đưa lại đứng cuối; việc vẫn ở sticky", () => {
    const [a, b, c] = tasks(3) as [number, number, number];
    expect(choose(b)).toEqual({ ok: true });
    choose(a);
    choose(c);
    expect(today()).toEqual({ day: DAY1, items: [ref(b), ref(a), ref(c)], previous: null });
    expect(choose(a, false)).toEqual({ ok: true });
    expect(ids()).toEqual([b, c]);
    choose(a);
    expect(ids()).toEqual([b, c, a]);
    expect(getBoard.get(MAI).stickies[0]!.tasks).toHaveLength(3);
  });

  it("AC-16: đưa vào lần nữa không đổi vị trí; bỏ ra mục không có trong ngày là không làm gì", () => {
    const [a, b] = tasks(2) as [number, number];
    choose(a);
    choose(b);
    expect(choose(a)).toEqual({ ok: true });
    expect(ids()).toEqual([a, b]);
    expect(choose(999, false)).toEqual({ ok: true });
    expect(ids()).toEqual([a, b]);
  });

  it("AC-16: việc của người khác, không tồn tại, đã xoá, trong sticky đã xoá → task_not_found; việc đã xong thì nhận", () => {
    const s = stickyId();
    const [a, deleted] = tasks(2, s) as [number, number];
    const gone = stickyId(MAI, "T");
    const inGone = taskId(gone);
    setTaskDeleted.set(MAI, deleted, true);
    setStickyDeleted.set(MAI, gone, true);
    const notFound = { ok: false, error: "task_not_found" };
    expect(choose(a, true, DAY1, AN)).toEqual(notFound);
    for (const id of [999, deleted, inGone]) expect(choose(id)).toEqual(notFound);
    expect(ids()).toEqual([]);
    setDone.set(MAI, a, true);
    expect(choose(a)).toEqual({ ok: true });
  });

  it("AC-16: bỏ ra không kiểm việc còn hay không", () => {
    const [a] = tasks(1) as [number];
    choose(a);
    setTaskDeleted.set(MAI, a, true);
    expect(choose(a, false)).toEqual({ ok: true });
    setTaskDeleted.set(MAI, a, false);
    expect(ids()).toEqual([]);
  });

  it("AC-9, AC-16: ngày sai dạng → invalid_input; khác ngày của server → day_changed, không ghi ngày nào, xét trước luật khác", () => {
    const [a] = tasks(1) as [number];
    expect(choose(a, true, "2026-12-32")).toEqual({ ok: false, error: "invalid_input" });
    expect(choose(a, true, DAY2)).toEqual({ ok: false, error: "day_changed" });
    at(DAY2, "00:00");
    expect(choose(a)).toEqual({ ok: false, error: "day_changed" });
    expect(choose(999)).toEqual({ ok: false, error: "day_changed" });
    expect(choose(a, false)).toEqual({ ok: false, error: "day_changed" });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM todo_today_item").get()).toEqual({ n: 0 });
  });

  it("mỗi lệnh lấy giờ một lần", () => {
    const [a, b] = tasks(2) as [number, number];
    for (const run of [() => choose(a), () => choose(a, false), () => choose(b), () => place(b, null), () => getBoard.get(MAI)]) {
      clockReads = 0;
      run();
      expect(clockReads).toBe(1);
    }
  });

  it("AC-14: trần 20 mục có việc còn trên bảng, kể cả đã xong; đưa lại mục đang có vẫn được; hoàn tác không bị chặn", () => {
    const all = tasks(22);
    for (const id of all.slice(0, 20)) expect(choose(id)).toEqual({ ok: true });
    setDone.set(MAI, all[0]!, true);
    expect(choose(all[20]!)).toEqual({ ok: false, error: "today_limit" });
    expect(choose(all[0]!)).toEqual({ ok: true });
    setTaskDeleted.set(MAI, all[1]!, true);
    expect(choose(all[20]!)).toEqual({ ok: true });
    setTaskDeleted.set(MAI, all[1]!, false);
    expect(ids()).toHaveLength(21);
    expect(choose(all[21]!)).toEqual({ ok: false, error: "today_limit" });
  });

  it("AC-14: đưa lại mục đã bỏ ra cũng xét trần", () => {
    const all = tasks(21);
    for (const id of all.slice(0, 20)) choose(id);
    choose(all[0]!, false);
    choose(all[20]!);
    expect(choose(all[0]!)).toEqual({ ok: false, error: "today_limit" });
  });
});

describe("147 PlaceTodayItem", () => {
  it("AC-4: đặt trước mốc và cuối; thứ tự trong sticky không đổi", () => {
    const [a, b, c] = tasks(3) as [number, number, number];
    for (const id of [a, b, c]) choose(id);
    expect(place(c, b)).toEqual({ ok: true });
    place(c, a);
    expect(ids()).toEqual([c, a, b]);
    place(c, null);
    expect(ids()).toEqual([a, b, c]);
    expect(getBoard.get(MAI).stickies[0]!.tasks.map((t) => t.id)).toEqual([a, b, c]);
  });

  it("AC-16: trước chính nó → invalid_input, xét trước ngày; ngày cũ → day_changed; mục không có → today_item_not_found; mốc không có → place_changed", () => {
    const [a, b, c] = tasks(3) as [number, number, number];
    choose(a);
    choose(b);
    expect(place(a, a, DAY2)).toEqual({ ok: false, error: "invalid_input" });
    expect(place(a, null, "01/12")).toEqual({ ok: false, error: "invalid_input" });
    expect(place(c, null, DAY2)).toEqual({ ok: false, error: "day_changed" });
    expect(place(c, a)).toEqual({ ok: false, error: "today_item_not_found" });
    expect(place(a, c)).toEqual({ ok: false, error: "place_changed" });
    expect(place(a, null, DAY1, AN)).toEqual({ ok: false, error: "today_item_not_found" });
    choose(b, false);
    expect(place(b, a)).toEqual({ ok: false, error: "today_item_not_found" });
    expect(place(a, b)).toEqual({ ok: false, error: "place_changed" });
    expect(ids()).toEqual([a]);
  });

  it("AC-16: không kiểm việc còn hay không", () => {
    const [a, b] = tasks(2) as [number, number];
    choose(a);
    choose(b);
    setTaskDeleted.set(MAI, a, true);
    expect(place(b, a)).toEqual({ ok: true });
    expect(place(a, b)).toEqual({ ok: true });
  });
});

describe("147 GetBoard Hôm nay", () => {
  it("AC-10: việc hoặc sticky đã xoá thì mục không hiện; hoàn tác về đúng chỗ, kể cả sau khi đổi chỗ", () => {
    const s = stickyId();
    const t = stickyId(MAI, "T");
    const a = taskId(s);
    const b = taskId(t);
    const c = taskId(s);
    for (const id of [a, b, c]) choose(id);
    setTaskDeleted.set(MAI, b, true);
    expect(ids()).toEqual([a, c]);
    setTaskDeleted.set(MAI, b, false);
    expect(ids()).toEqual([a, b, c]);
    setStickyDeleted.set(MAI, t, true);
    expect(ids()).toEqual([a, c]);
    place(a, null);
    setStickyDeleted.set(MAI, t, false);
    expect(ids()).toEqual([b, c, a]);
  });

  it("AC-7, AC-8: sang 00:00 dải trống; hôm trước là ngày gần nhất có chọn, gồm cả việc đã xong và đã chọn lại", () => {
    const [a, b, c] = tasks(3) as [number, number, number];
    for (const id of [a, b, c]) choose(id);
    setDone.set(MAI, a, true);
    at(DAY1, "23:59");
    expect(ids()).toEqual([a, b, c]);
    at(DAY2, "00:00");
    expect(today()).toEqual({ day: DAY2, items: [], previous: { day: DAY1, items: [ref(a), ref(b), ref(c)] } });
    at("2026-12-07");
    choose(c, true, "2026-12-07");
    expect(today()).toEqual({ day: "2026-12-07", items: [ref(c)], previous: { day: DAY1, items: [ref(a), ref(b), ref(c)] } });
    at("2026-12-08");
    expect(today().previous).toEqual({ day: "2026-12-07", items: [ref(c)] });
  });

  it("AC-8: ngày mọi mục đã bỏ ra không tính; việc đã xoá không trong danh sách và không làm lùi ngày", () => {
    const [a, b] = tasks(2) as [number, number];
    choose(a);
    at(DAY2);
    choose(b, true, DAY2);
    at("2026-12-03");
    setTaskDeleted.set(MAI, b, true);
    expect(today().previous).toEqual({ day: DAY2, items: [] });
    setTaskDeleted.set(MAI, b, false);
    at(DAY2);
    choose(b, false, DAY2);
    at("2026-12-03");
    expect(today().previous).toEqual({ day: DAY1, items: [ref(a)] });
  });

  it("AC-16: chỉ có mục của chính người gọi", () => {
    const [a] = tasks(1) as [number];
    choose(a);
    at(DAY2);
    expect(today(AN)).toEqual({ day: DAY2, items: [], previous: null });
  });

  it("AC-11: việc đã xong đang ở Hôm nay luôn có trong bảng, ngoài 20 việc xong gần nhất; doneCount không đổi", () => {
    const s = stickyId();
    const all = tasks(23, s);
    choose(all[0]!);
    all.forEach((id, i) => {
      now = new Date(Date.parse("2026-12-01T03:00:00.000Z") + i * 1000);
      setDone.set(MAI, id, true);
    });
    const sticky = () => getBoard.get(MAI).stickies[0]!;
    expect(sticky().doneCount).toBe(23);
    expect(sticky().tasks.map((t) => t.id)).toEqual([...all.slice(3).reverse(), all[0]]);
    choose(all[0]!, false);
    expect(sticky().tasks).toHaveLength(20);
    choose(all[0]!);
    at(DAY2);
    expect(sticky().tasks).toHaveLength(20);
  });
});
