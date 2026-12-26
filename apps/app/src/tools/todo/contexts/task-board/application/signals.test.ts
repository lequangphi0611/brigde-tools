import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import { SqliteSignalRepository } from "../infrastructure/sqlite-signal-repository.ts";
import { SqliteTaskBoardRepository } from "../infrastructure/sqlite-task-board-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { ChooseForToday } from "./choose-for-today.ts";
import { GetBoard } from "./get-board.ts";
import { OpenChildSticky } from "./open-child-sticky.ts";
import { PlaceTask } from "./place-task.ts";
import { RenameTask } from "./rename-task.ts";
import { SetDoing } from "./set-doing.ts";
import { SetDue } from "./set-due.ts";
import { SetImportant } from "./set-important.ts";
import { SetStickyDeleted } from "./set-sticky-deleted.ts";
import { SetTaskDeleted } from "./set-task-deleted.ts";
import { SetTaskDone } from "./set-task-done.ts";

const MAI = 1;
const AN = 2;
const task = (id: number): ItemRef => ({ kind: "task", id });

let db: Database;
let now: Date;
let getBoard: GetBoard;
let addSticky: AddSticky;
let addTask: AddTask;
let openChild: OpenChildSticky;
let setDone: SetTaskDone;
let setTaskDeleted: SetTaskDeleted;
let setStickyDeleted: SetStickyDeleted;
let placeTask: PlaceTask;
let renameTask: RenameTask;
let chooseForToday: ChooseForToday;
let setImportant: SetImportant;
let setDue: SetDue;
let setDoing: SetDoing;

let seq = 0;
const key = () => (++seq).toString(16).padStart(32, "0");

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  now = new Date("2026-12-01T03:00:00.000Z");
  const deps = {
    repository: new SqliteTaskBoardRepository(db),
    todayRepository: new SqliteTodayRepository(db),
    signalRepository: new SqliteSignalRepository(db),
    unitOfWork: new SqliteUnitOfWork(db),
    clock: { now: () => now },
  };
  getBoard = new GetBoard(deps);
  addSticky = new AddSticky(deps);
  addTask = new AddTask(deps);
  openChild = new OpenChildSticky(deps);
  setDone = new SetTaskDone(deps);
  setTaskDeleted = new SetTaskDeleted(deps);
  setStickyDeleted = new SetStickyDeleted(deps);
  placeTask = new PlaceTask(deps);
  renameTask = new RenameTask(deps);
  chooseForToday = new ChooseForToday(deps);
  setImportant = new SetImportant(deps);
  setDue = new SetDue(deps);
  setDoing = new SetDoing(deps);
});
afterEach(() => db.close());

function stickyId(userId = MAI, name = "S"): number {
  const out = addSticky.add(userId, { name, color: 1, clientKey: key() });
  if (!out.ok) throw new Error(out.error);
  return out.sticky.id;
}
function taskId(sticky: number, title = "A", userId = MAI): number {
  const out = addTask.add(userId, sticky, { title, clientKey: key() });
  if (!out.ok) throw new Error(out.error);
  return out.task.id;
}
const signals = (userId = MAI) => getBoard.get(userId).signals;
const rows = () => db.raw.prepare("SELECT * FROM todo_signal ORDER BY user_id, ref_id").all();

describe("150a SetImportant, SetDue", () => {
  it("AC-15: đánh dấu lại giữ mốc; bỏ rồi đánh dấu lại lấy mốc mới", () => {
    const id = taskId(stickyId());
    expect(setImportant.set(MAI, task(id), true)).toEqual({ ok: true });
    now = new Date("2026-12-02T03:00:00.000Z");
    expect(setImportant.set(MAI, task(id), true)).toEqual({ ok: true });
    expect(signals()).toEqual([{ ref: task(id), importantAt: "2026-12-01T03:00:00.000Z", due: null, doingAt: null }]);
    setImportant.set(MAI, task(id), false);
    expect(signals()).toEqual([]);
    setImportant.set(MAI, task(id), true);
    expect(signals()[0]!.importantAt).toBe("2026-12-02T03:00:00.000Z");
  });

  it("AC-12: hạn và cờ không ghi đè nhau", () => {
    const id = taskId(stickyId());
    setImportant.set(MAI, task(id), true);
    expect(setDue.set(MAI, task(id), "2026-11-28")).toEqual({ ok: true });
    expect(signals()).toEqual([{ ref: task(id), importantAt: "2026-12-01T03:00:00.000Z", due: "2026-11-28", doingAt: null }]);
    setDue.set(MAI, task(id), null);
    expect(signals()).toEqual([{ ref: task(id), importantAt: "2026-12-01T03:00:00.000Z", due: null, doingAt: null }]);
  });

  it("AC-15: ngày sai thì invalid_input, không ghi", () => {
    const id = taskId(stickyId());
    for (const due of ["2026-02-30", "1999-12-31", "2100-01-01", "mai"]) expect(setDue.set(MAI, task(id), due)).toEqual({ ok: false, error: "invalid_input" });
    expect(rows()).toEqual([]);
  });

  it("AC-15: lệnh không đổi gì thì không tạo hàng", () => {
    const id = taskId(stickyId());
    expect(setImportant.set(MAI, task(id), false)).toEqual({ ok: true });
    expect(setDue.set(MAI, task(id), null)).toEqual({ ok: true });
    expect(rows()).toEqual([]);
  });

  it("AC-15: việc của người khác, không có, đã xoá, sticky đã xoá, nhánh đã xoá → task_not_found", () => {
    const s = stickyId();
    const mine = taskId(s);
    const deleted = taskId(s, "xoá");
    setTaskDeleted.set(MAI, deleted, true);
    const gone = stickyId(MAI, "G");
    const inGone = taskId(gone);
    setStickyDeleted.set(MAI, gone, true);
    const parent = taskId(s, "P");
    const child = openChild.open(MAI, parent);
    if (!child.ok) throw new Error(child.error);
    const k = taskId(child.sticky.id, "K");
    setTaskDeleted.set(MAI, parent, true);
    for (const [user, id] of [[AN, mine], [MAI, 999], [MAI, deleted], [MAI, inGone], [MAI, k]] as const) {
      expect(setImportant.set(user, task(id), true)).toEqual({ ok: false, error: "task_not_found" });
      expect(setImportant.set(user, task(id), false)).toEqual({ ok: false, error: "task_not_found" });
      expect(setDue.set(user, task(id), "2026-12-04")).toEqual({ ok: false, error: "task_not_found" });
      expect(setDue.set(user, task(id), null)).toEqual({ ok: false, error: "task_not_found" });
    }
    expect(rows()).toEqual([]);
  });

  it("AC-8: việc đã xong không đổi được; lệnh trùng giá trị đang có thì xong, không ghi", () => {
    const id = taskId(stickyId());
    setImportant.set(MAI, task(id), true);
    setDue.set(MAI, task(id), "2026-12-04");
    setDone.set(MAI, id, true);
    const before = rows();
    expect(setImportant.set(MAI, task(id), false)).toEqual({ ok: false, error: "task_done" });
    expect(setDue.set(MAI, task(id), "2026-12-07")).toEqual({ ok: false, error: "task_done" });
    expect(setDue.set(MAI, task(id), null)).toEqual({ ok: false, error: "task_done" });
    expect(setImportant.set(MAI, task(id), true)).toEqual({ ok: true });
    expect(setDue.set(MAI, task(id), "2026-12-04")).toEqual({ ok: true });
    expect(rows()).toEqual(before);
  });
});

describe("150a GetBoard trả signals", () => {
  it("AC-15: chỉ của người gọi, chỉ việc có trong câu trả lời, gồm cả việc đã xong", () => {
    const s = stickyId();
    const ids = Array.from({ length: 22 }, (_, i) => taskId(s, `v${i}`));
    ids.forEach((id) => setImportant.set(MAI, task(id), true));
    ids.forEach((id, i) => {
      now = new Date(Date.UTC(2026, 11, 1, 3, 0, i));
      setDone.set(MAI, id, true);
    });
    const shown = getBoard.get(MAI).stickies.flatMap((x) => x.tasks.map((t) => t.id));
    expect(shown).toHaveLength(20);
    expect(signals().map((x) => x.ref.id).sort((a, b) => a - b)).toEqual([...shown].sort((a, b) => a - b));
    expect(signals(AN)).toEqual([]);
  });

  it("AC-16, AC-9: tick, xoá, hoàn tác, đổi tên, chuyển không đổi hàng tín hiệu nào", () => {
    const s = stickyId();
    const other = stickyId(MAI, "Khác");
    const id = taskId(s);
    setImportant.set(MAI, task(id), true);
    setDue.set(MAI, task(id), "2026-12-04");
    chooseForToday.choose(MAI, { day: "2026-12-01", ref: task(id), chosen: true });
    const before = rows();
    const intact = () => expect(signals()).toHaveLength(1);
    setTaskDeleted.set(MAI, id, true);
    expect(signals()).toEqual([]);
    setTaskDeleted.set(MAI, id, false);
    intact();
    setStickyDeleted.set(MAI, s, true);
    expect(signals()).toEqual([]);
    setStickyDeleted.set(MAI, s, false);
    intact();
    placeTask.place(MAI, id, other, null);
    renameTask.rename(MAI, id, "Đổi");
    setDone.set(MAI, id, true);
    setDone.set(MAI, id, false);
    intact();
    expect(rows()).toEqual(before);
  });

  it("AC-9: đặt được cho việc gốc đang khoá tick, không đụng việc con", () => {
    const parent = taskId(stickyId(), "P");
    const child = openChild.open(MAI, parent);
    if (!child.ok) throw new Error(child.error);
    const k = taskId(child.sticky.id, "K");
    expect(setImportant.set(MAI, task(parent), true)).toEqual({ ok: true });
    expect(signals().map((x) => x.ref.id)).toEqual([parent]);
    setDue.set(MAI, task(k), "2026-12-04");
    expect(signals().find((x) => x.ref.id === parent)!.due).toBeNull();
  });
});

describe("195 SetDoing", () => {
  const AT = "2026-12-01T03:00:00.000Z";

  it("AC-12: đánh dấu lại giữ mốc; bỏ rồi đánh dấu lại lấy mốc mới; hàng chỉ có nhãn cũng được trả", () => {
    const id = taskId(stickyId());
    expect(setDoing.set(MAI, task(id), false)).toEqual({ ok: true });
    expect(rows()).toEqual([]);
    expect(setDoing.set(MAI, task(id), true)).toEqual({ ok: true });
    now = new Date("2026-12-02T03:00:00.000Z");
    expect(setDoing.set(MAI, task(id), true)).toEqual({ ok: true });
    expect(signals()).toEqual([{ ref: task(id), importantAt: null, due: null, doingAt: AT }]);
    setDoing.set(MAI, task(id), false);
    expect(signals()).toEqual([]);
    setDoing.set(MAI, task(id), true);
    expect(signals()[0]!.doingAt).toBe("2026-12-02T03:00:00.000Z");
  });

  it("AC-6: nhãn, cờ và hạn không ghi đè nhau", () => {
    const id = taskId(stickyId());
    setImportant.set(MAI, task(id), true);
    setDue.set(MAI, task(id), "2026-12-04");
    setDoing.set(MAI, task(id), true);
    expect(signals()).toEqual([{ ref: task(id), importantAt: AT, due: "2026-12-04", doingAt: AT }]);
    setDoing.set(MAI, task(id), false);
    expect(signals()).toEqual([{ ref: task(id), importantAt: AT, due: "2026-12-04", doingAt: null }]);
  });

  it("AC-3: nhiều việc cùng lúc, việc gốc và việc con riêng nhau, không đụng Hôm nay", () => {
    const s = stickyId();
    const a = taskId(s);
    const parent = taskId(s, "P");
    const child = openChild.open(MAI, parent);
    if (!child.ok) throw new Error(child.error);
    const k = taskId(child.sticky.id, "K");
    setDoing.set(MAI, task(a), true);
    setDoing.set(MAI, task(k), true);
    expect(signals().map((x) => x.ref.id)).toEqual([a, k]);
    expect(getBoard.get(MAI).today.items).toEqual([]);
  });

  it("AC-8: việc của người khác, không có, đã xoá → task_not_found; việc đã xong → task_done, lệnh trùng giá trị thì xong", () => {
    const s = stickyId();
    const id = taskId(s);
    const deleted = taskId(s, "xoá");
    setTaskDeleted.set(MAI, deleted, true);
    for (const [user, target] of [[AN, id], [MAI, 999], [MAI, deleted]] as const) {
      for (const on of [true, false]) expect(setDoing.set(user, task(target), on)).toEqual({ ok: false, error: "task_not_found" });
    }
    expect(rows()).toEqual([]);
    setDoing.set(MAI, task(id), true);
    setDone.set(MAI, id, true);
    const before = rows();
    expect(setDoing.set(MAI, task(id), false)).toEqual({ ok: false, error: "task_done" });
    expect(setDoing.set(MAI, task(id), true)).toEqual({ ok: true });
    expect(rows()).toEqual(before);
  });

  it("AC-4, AC-5: tick, bỏ tick, mở lại lan lên, xoá rồi hoàn tác, đổi tên, chuyển không đổi hàng tín hiệu", () => {
    const s = stickyId();
    const other = stickyId(MAI, "Khác");
    const parent = taskId(s, "P");
    const child = openChild.open(MAI, parent);
    if (!child.ok) throw new Error(child.error);
    const k = taskId(child.sticky.id, "K");
    setDoing.set(MAI, task(parent), true);
    const before = rows();
    setDone.set(MAI, k, true);
    setDone.set(MAI, parent, true);
    setDone.set(MAI, k, false);
    setTaskDeleted.set(MAI, parent, true);
    setTaskDeleted.set(MAI, parent, false);
    setStickyDeleted.set(MAI, s, true);
    setStickyDeleted.set(MAI, s, false);
    placeTask.place(MAI, parent, other, null);
    renameTask.rename(MAI, parent, "Đổi");
    expect(rows()).toEqual(before);
    expect(signals()).toEqual([{ ref: task(parent), importantAt: null, due: null, doingAt: AT }]);
  });
});
