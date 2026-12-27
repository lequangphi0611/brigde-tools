import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { SqliteSignalRepository } from "../infrastructure/sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { EditSticky } from "./edit-sticky.ts";
import { RenameTask } from "./rename-task.ts";
import { SetStickyDeleted } from "./set-sticky-deleted.ts";
import { SetTaskDeleted } from "./set-task-deleted.ts";
import { GetBoard } from "./get-board.ts";
import { PlaceSticky } from "./place-sticky.ts";
import { PlaceTask } from "./place-task.ts";
import { SetTaskDone } from "./set-task-done.ts";
import { InMemoryTaskBoardRepository } from "./testing/in-memory-task-board-repository.ts";

const MAI = 1;
const AN = 2;
let now: Date;
let db: Database;
let repository: InMemoryTaskBoardRepository;
let runs: number;
let getBoard: GetBoard;
let addSticky: AddSticky;
let addTask: AddTask;
let setDone: SetTaskDone;
let renameTask: RenameTask;
let editSticky: EditSticky;
let setTaskDeleted: SetTaskDeleted;
let setStickyDeleted: SetStickyDeleted;
let placeTask: PlaceTask;
let placeSticky: PlaceSticky;

let seq = 0;
const key = () => (++seq).toString(16).padStart(32, "0");

beforeEach(() => {
  now = new Date("2026-12-22T01:00:00.000Z");
  repository = new InMemoryTaskBoardRepository();
  runs = 0;
  const unitOfWork: UnitOfWork = { run: (fn) => (runs++, fn()) };
  const clock = { now: () => now };
  // 147: Hôm nay không có mục nào ở các test này.
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  getBoard = new GetBoard({ repository, todayRepository: new SqliteTodayRepository(db), signalRepository: new SqliteSignalRepository(db), unitOfWork, clock });
  addSticky = new AddSticky({ repository, unitOfWork, clock });
  addTask = new AddTask({ repository, unitOfWork, clock });
  setDone = new SetTaskDone({ repository, unitOfWork, clock });
  renameTask = new RenameTask({ repository, unitOfWork });
  editSticky = new EditSticky({ repository, unitOfWork });
  setTaskDeleted = new SetTaskDeleted({ repository, unitOfWork, clock });
  setStickyDeleted = new SetStickyDeleted({ repository, unitOfWork, clock });
  placeTask = new PlaceTask({ repository, unitOfWork });
  placeSticky = new PlaceSticky({ repository, unitOfWork });
});

afterEach(() => db.close());

const sticky = (userId: number, name: string, color = 1, clientKey = key()) => addSticky.add(userId, { name, color, clientKey });
function stickyId(userId: number, name: string): number {
  const out = sticky(userId, name);
  if (!out.ok) throw new Error(out.error);
  return out.sticky.id;
}
const task = (userId: number, id: number, title: string, clientKey = key()) => addTask.add(userId, id, { title, clientKey });
function taskId(userId: number, sticky: number, title: string): number {
  const out = task(userId, sticky, title);
  if (!out.ok) throw new Error(out.error);
  return out.task.id;
}

describe("145 AddSticky", () => {
  it("chuẩn hoá tên, ghi createdAt từ Clock, trong UnitOfWork", () => {
    expect(sticky(MAI, "  Việc chung ", 3)).toEqual({ ok: true, sticky: { id: 1, name: "Việc chung", color: 3, parent: null, createdAt: now.toISOString(), position: 1, deletedAt: null, spot: null, doneCount: 0, tasks: [] } });
    expect(runs).toBe(1);
  });

  it("từ chối tên, màu, khoá không hợp lệ", () => {
    expect(sticky(MAI, " ")).toEqual({ ok: false, error: "invalid_name" });
    expect(sticky(MAI, "a", 7)).toEqual({ ok: false, error: "invalid_color" });
    expect(sticky(MAI, "a", 1, "xyz")).toEqual({ ok: false, error: "invalid_input" });
    expect(getBoard.get(MAI).stickies).toEqual([]);
  });

  it("trùng tên chỉ trong bảng của một người (AC-10, AC-15)", () => {
    sticky(MAI, "Việc chung");
    expect(sticky(MAI, " việc CHUNG ")).toEqual({ ok: false, error: "sticky_name_taken" });
    expect(sticky(AN, "Việc chung")).toMatchObject({ ok: true });
  });

  it("tối đa 20; gửi lại sticky thứ 20 đã lưu không bị báo đủ hay trùng tên (AC-19)", () => {
    for (let i = 1; i <= 19; i++) stickyId(MAI, `S${i}`);
    const last = key();
    const first = sticky(MAI, "S20", 1, last);
    expect(sticky(MAI, "S20", 1, last)).toEqual(first);
    expect(sticky(MAI, "S21")).toEqual({ ok: false, error: "sticky_limit" });
    expect(getBoard.get(MAI).stickies).toHaveLength(20);
  });

  it("clientKey của người khác không ảnh hưởng", () => {
    const shared = key();
    sticky(MAI, "Của Mai", 1, shared);
    expect(sticky(AN, "Của An", 2, shared)).toMatchObject({ ok: true, sticky: { name: "Của An" } });
  });
});

describe("145 AddTask", () => {
  it("thêm việc vào sticky của mình", () => {
    const s = stickyId(MAI, "S");
    const k = key();
    expect(task(MAI, s, " Họp ", k)).toEqual({ ok: true, task: { id: 1, stickyId: s, title: "Họp", clientKey: k, createdAt: now.toISOString(), doneAt: null, position: 1, deletedAt: null } });
  });

  it("sticky của người khác hay không tồn tại → sticky_not_found, không ghi (AC-15)", () => {
    const s = stickyId(MAI, "S");
    expect(task(AN, s, "Chen vào")).toEqual({ ok: false, error: "sticky_not_found" });
    expect(task(AN, 999, "Chen vào")).toEqual({ ok: false, error: "sticky_not_found" });
    expect(getBoard.get(MAI).stickies[0]!.tasks).toEqual([]);
  });

  it("từ chối tên và khoá không hợp lệ", () => {
    const s = stickyId(MAI, "S");
    expect(task(MAI, s, "a".repeat(201))).toEqual({ ok: false, error: "invalid_title" });
    expect(task(MAI, s, "a\nb")).toEqual({ ok: false, error: "invalid_title" });
    expect(task(MAI, s, "a", "")).toEqual({ ok: false, error: "invalid_input" });
  });

  it("200 việc chưa xong mỗi sticky, việc đã xong không tính; gửi lại việc thứ 200 không bị báo đủ (AC-19)", () => {
    const s = stickyId(MAI, "S");
    const done = taskId(MAI, s, "đã xong");
    setDone.set(MAI, done, true);
    for (let i = 1; i <= 199; i++) taskId(MAI, s, `v${i}`);
    const k = key();
    const last = task(MAI, s, "v200", k);
    expect(task(MAI, s, "v200", k)).toEqual(last);
    expect(task(MAI, s, "v201")).toEqual({ ok: false, error: "task_limit" });
    expect(getBoard.get(MAI).stickies[0]!.tasks).toHaveLength(201);
  });

  it("tên việc được trùng; clientKey của người khác không ảnh hưởng", () => {
    const mine = stickyId(MAI, "S");
    const theirs = stickyId(AN, "S");
    const shared = key();
    task(MAI, mine, "A", shared);
    expect(task(MAI, mine, "A")).toMatchObject({ ok: true, task: { id: 2 } });
    expect(task(AN, theirs, "B", shared)).toMatchObject({ ok: true, task: { title: "B" } });
  });
});

describe("145 SetTaskDone", () => {
  it("AC-18: doneAt là lần đầu báo xong, bỏ tick về null, createdAt không đổi", () => {
    const s = stickyId(MAI, "S");
    const id = taskId(MAI, s, "A");
    const createdAt = "2026-12-22T01:00:00.000Z";
    now = new Date("2026-12-22T03:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T03:00:00.000Z" } });
    now = new Date("2026-12-22T04:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T03:00:00.000Z" } });
    expect(repository.doneWrites).toBe(1);
    expect(setDone.set(MAI, id, false)).toMatchObject({ ok: true, task: { createdAt, doneAt: null } });
    now = new Date("2026-12-22T05:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T05:00:00.000Z" } });
  });

  it("việc của người khác hay không tồn tại → task_not_found, không đổi (AC-15)", () => {
    const id = taskId(MAI, stickyId(MAI, "S"), "A");
    expect(setDone.set(AN, id, true)).toEqual({ ok: false, error: "task_not_found" });
    expect(setDone.set(AN, 999, true)).toEqual({ ok: false, error: "task_not_found" });
    expect(repository.doneWrites).toBe(0);
  });
});

describe("145 GetBoard", () => {
  it("sticky theo thứ tự tạo; việc chưa xong theo thứ tự tạo, đã xong cuối (xong gần nhất trước); chỉ của người gọi", () => {
    const s1 = stickyId(MAI, "Một");
    stickyId(MAI, "Hai");
    stickyId(AN, "Của An");
    const [a, b, c] = ["A", "B", "C"].map((t) => taskId(MAI, s1, t));
    setDone.set(MAI, a!, true);
    now = new Date("2026-12-22T02:00:00.000Z");
    setDone.set(MAI, b!, true);
    const board = getBoard.get(MAI);
    expect(board.stickies.map((s) => s.name)).toEqual(["Một", "Hai"]);
    expect(board.stickies[0]!.tasks.map((t) => t.id)).toEqual([c, b, a]);
    expect(board.stickies[1]!.tasks).toEqual([]);
  });
});

describe("146 GetBoard việc đã xong", () => {
  it("AC-15: mỗi sticky tối đa 20 việc xong gần nhất, doneCount là tổng thật; việc chưa xong đủ cả", () => {
    const s = stickyId(MAI, "S");
    const open = taskId(MAI, s, "chưa xong");
    const done = Array.from({ length: 25 }, (_, i) => {
      const id = taskId(MAI, s, `v${i}`);
      now = new Date(Date.UTC(2026, 11, 22, 2, i));
      setDone.set(MAI, id, true);
      return id;
    });
    const sticky = getBoard.get(MAI).stickies[0]!;
    expect(sticky.doneCount).toBe(25);
    expect(sticky.tasks.map((t) => t.id)).toEqual([open, ...done.slice(5).reverse()]);
  });
});

const tasksOf = (userId: number, id: number) => getBoard.get(userId).stickies.find((s) => s.id === id)!.tasks;

describe("146 RenameTask", () => {
  it("AC-1: đổi tên đã chuẩn hoá; id, createdAt, doneAt, position giữ nguyên, kể cả việc đã xong", () => {
    const s = stickyId(MAI, "S");
    const id = taskId(MAI, s, "Nôp phiếu");
    setDone.set(MAI, id, true);
    const before = tasksOf(MAI, s)[0]!;
    now = new Date("2026-12-23T02:00:00.000Z");
    expect(renameTask.rename(MAI, id, "  Nộp phiếu ")).toEqual({ ok: true, task: { ...before, title: "Nộp phiếu" } });
    expect(tasksOf(MAI, s)).toEqual([{ ...before, title: "Nộp phiếu" }]);
  });

  it("AC-2, AC-15: tên không hợp lệ, việc của người khác, không tồn tại, đã xoá, trong sticky đã xoá", () => {
    const s = stickyId(MAI, "S");
    const a = taskId(MAI, s, "A");
    const b = taskId(MAI, s, "B");
    expect(renameTask.rename(MAI, a, " ")).toEqual({ ok: false, error: "invalid_title" });
    expect(renameTask.rename(MAI, a, "x".repeat(201))).toEqual({ ok: false, error: "invalid_title" });
    const missing = { ok: false, error: "task_not_found" };
    expect(renameTask.rename(AN, a, "chen")).toEqual(missing);
    expect(renameTask.rename(MAI, 999, "chen")).toEqual(missing);
    setTaskDeleted.set(MAI, a, true);
    expect(renameTask.rename(MAI, a, "x")).toEqual(missing);
    expect(setDone.set(MAI, a, true)).toEqual(missing);
    setStickyDeleted.set(MAI, s, true);
    expect(renameTask.rename(MAI, b, "x")).toEqual(missing);
    expect(setDone.set(MAI, b, true)).toEqual(missing);
  });
});

describe("146 EditSticky", () => {
  it("AC-3: đổi tên và màu, giữ chỗ và việc; đổi hoa thường của chính tên đó không báo trùng", () => {
    const s = stickyId(MAI, "Việc chung");
    stickyId(MAI, "Dự án");
    taskId(MAI, s, "A");
    expect(editSticky.edit(MAI, s, { name: " việc Chung ", color: 3 })).toMatchObject({ ok: true, sticky: { id: s, name: "việc Chung", color: 3, position: 1, tasks: [{ title: "A" }] } });
    expect(getBoard.get(MAI).stickies.map((x) => [x.name, x.color])).toEqual([["việc Chung", 3], ["Dự án", 1]]);
  });

  it("AC-4, AC-15: tên, màu, trùng tên; của người khác hay đã xoá → sticky_not_found", () => {
    const s = stickyId(MAI, "Việc chung");
    const other = stickyId(MAI, "Dự án");
    expect(editSticky.edit(MAI, s, { name: "", color: 1 })).toEqual({ ok: false, error: "invalid_name" });
    expect(editSticky.edit(MAI, s, { name: "a".repeat(41), color: 1 })).toEqual({ ok: false, error: "invalid_name" });
    expect(editSticky.edit(MAI, s, { name: "x", color: 7 })).toEqual({ ok: false, error: "invalid_color" });
    expect(editSticky.edit(MAI, s, { name: " dự ÁN ", color: 1 })).toEqual({ ok: false, error: "sticky_name_taken" });
    const missing = { ok: false, error: "sticky_not_found" };
    expect(editSticky.edit(AN, s, { name: "chen", color: 2 })).toEqual(missing);
    expect(editSticky.edit(MAI, 999, { name: "chen", color: 2 })).toEqual(missing);
    setStickyDeleted.set(MAI, other, true);
    expect(editSticky.edit(MAI, other, { name: "x", color: 1 })).toEqual(missing);
    expect(editSticky.edit(MAI, s, { name: "Dự án", color: 1 })).toMatchObject({ ok: true });
  });
});

describe("146 SetTaskDeleted", () => {
  it("AC-5, AC-15: xoá ẩn việc, lặp lại giữ mốc đầu; khôi phục về đúng chỗ với doneAt cũ, lặp lại không ghi", () => {
    const s = stickyId(MAI, "S");
    const [a, b, c] = ["A", "B", "C"].map((t) => taskId(MAI, s, t));
    expect(setTaskDeleted.set(MAI, b!, true)).toEqual({ ok: true });
    expect(tasksOf(MAI, s).map((t) => t.id)).toEqual([a, c]);
    const first = repository.findTaskIncludingDeleted(MAI, b!)!.deletedAt;
    expect(first).toBe(now.toISOString());
    now = new Date("2026-12-23T02:00:00.000Z");
    expect(setTaskDeleted.set(MAI, b!, true)).toEqual({ ok: true });
    expect(repository.findTaskIncludingDeleted(MAI, b!)!.deletedAt).toBe(first);
    expect(setTaskDeleted.set(MAI, b!, false)).toEqual({ ok: true });
    expect(setTaskDeleted.set(MAI, b!, false)).toEqual({ ok: true });
    expect(repository.deletedWrites).toBe(2);
    expect(tasksOf(MAI, s).map((t) => t.id)).toEqual([a, b, c]);
    setDone.set(MAI, a!, true);
    const doneAt = now.toISOString();
    setTaskDeleted.set(MAI, a!, true);
    setTaskDeleted.set(MAI, a!, false);
    expect(tasksOf(MAI, s).find((t) => t.id === a)!.doneAt).toBe(doneAt);
  });

  it("AC-7: khôi phục không bị chặn bởi giới hạn 200; hàng đã xoá không tính vào giới hạn", () => {
    const s = stickyId(MAI, "S");
    const first = taskId(MAI, s, "v0");
    for (let i = 1; i < 200; i++) taskId(MAI, s, `v${i}`);
    setTaskDeleted.set(MAI, first, true);
    taskId(MAI, s, "thay chỗ");
    expect(setTaskDeleted.set(MAI, first, false)).toEqual({ ok: true });
    expect(tasksOf(MAI, s)).toHaveLength(201);
  });

  it("AC-7, AC-15: người khác, không tồn tại → task_not_found; sticky đã xoá thì không xoá được, khôi phục báo sticky_deleted", () => {
    const s = stickyId(MAI, "S");
    const a = taskId(MAI, s, "A");
    const b = taskId(MAI, s, "B");
    const missing = { ok: false, error: "task_not_found" };
    for (const deleted of [true, false]) {
      expect(setTaskDeleted.set(AN, a, deleted)).toEqual(missing);
      expect(setTaskDeleted.set(MAI, 999, deleted)).toEqual(missing);
    }
    setTaskDeleted.set(MAI, a, true);
    setStickyDeleted.set(MAI, s, true);
    expect(setTaskDeleted.set(MAI, b, true)).toEqual(missing);
    expect(setTaskDeleted.set(MAI, a, true)).toEqual({ ok: true });
    expect(setTaskDeleted.set(MAI, a, false)).toEqual({ ok: false, error: "sticky_deleted" });
    expect(repository.findTaskIncludingDeleted(MAI, a)!.deletedAt).not.toBeNull();
    expect(setTaskDeleted.set(AN, a, false)).toEqual(missing);
  });
});

describe("146 SetStickyDeleted", () => {
  it("AC-6: xoá rồi khôi phục trả sticky về đúng chỗ với các việc đang có, việc xoá riêng vẫn bị xoá", () => {
    const s = stickyId(MAI, "S");
    const t = stickyId(MAI, "T");
    const a = taskId(MAI, s, "A");
    const gone = taskId(MAI, s, "xoá riêng");
    setTaskDeleted.set(MAI, gone, true);
    expect(setStickyDeleted.set(MAI, s, true)).toEqual({ ok: true });
    expect(getBoard.get(MAI).stickies.map((x) => x.id)).toEqual([t]);
    expect(setStickyDeleted.set(MAI, s, true)).toEqual({ ok: true });
    expect(setStickyDeleted.set(MAI, s, false)).toEqual({ ok: true });
    expect(repository.deletedWrites).toBe(3);
    expect(getBoard.get(MAI).stickies.map((x) => x.id)).toEqual([s, t]);
    expect(tasksOf(MAI, s).map((x) => x.id)).toEqual([a]);
  });

  it("AC-6, AC-7: sticky đã xoá không giữ tên, không tính vào 20; khôi phục xét trùng tên và giới hạn", () => {
    const s = stickyId(MAI, "S");
    setStickyDeleted.set(MAI, s, true);
    const again = stickyId(MAI, "s");
    expect(setStickyDeleted.set(MAI, s, false)).toEqual({ ok: false, error: "sticky_name_taken" });
    setStickyDeleted.set(MAI, again, true);
    for (let i = 1; i <= 20; i++) stickyId(MAI, `S${i}`);
    expect(setStickyDeleted.set(MAI, s, false)).toEqual({ ok: false, error: "sticky_limit" });
    expect(getBoard.get(MAI).stickies).toHaveLength(20);
  });

  it("khôi phục sticky chưa xoá là không làm gì, kể cả khi đã đủ 20; người khác → sticky_not_found", () => {
    const s = stickyId(MAI, "S");
    for (let i = 1; i <= 19; i++) stickyId(MAI, `S${i}`);
    expect(setStickyDeleted.set(MAI, s, false)).toEqual({ ok: true });
    for (const deleted of [true, false]) {
      expect(setStickyDeleted.set(AN, s, deleted)).toEqual({ ok: false, error: "sticky_not_found" });
      expect(setStickyDeleted.set(MAI, 999, deleted)).toEqual({ ok: false, error: "sticky_not_found" });
    }
    expect(repository.deletedWrites).toBe(0);
  });
});

describe("146 gửi lại clientKey (AC-10, AC-15)", () => {
  it("việc đã xoá riêng hoặc cùng sticky → task_deleted, không tạo, không dựng lại", () => {
    const s = stickyId(MAI, "S");
    const other = stickyId(MAI, "Khác");
    const [k1, k2] = [key(), key()];
    task(MAI, s, "V", k1);
    task(MAI, s, "W", k2);
    setTaskDeleted.set(MAI, 1, true);
    expect(task(MAI, s, "V", k1)).toEqual({ ok: false, error: "task_deleted" });
    setStickyDeleted.set(MAI, s, true);
    expect(task(MAI, s, "W", k2)).toEqual({ ok: false, error: "task_deleted" });
    expect(task(MAI, other, "W", k2)).toEqual({ ok: false, error: "task_deleted" });
    expect(getBoard.get(MAI).stickies.map((x) => x.tasks)).toEqual([[]]);
  });

  it("việc đã chuyển sang sticky còn trên bảng thì trả đúng việc đó dù sticky trong URL đã xoá", () => {
    const s = stickyId(MAI, "S");
    const t = stickyId(MAI, "T");
    const k = key();
    task(MAI, s, "V", k);
    placeTask.place(MAI, 1, t, null);
    setStickyDeleted.set(MAI, s, true);
    expect(task(MAI, s, "V", k)).toMatchObject({ ok: true, task: { id: 1, stickyId: t } });
  });

  it("sticky đã xoá → sticky_deleted, không tạo, không dựng lại; khoá mới thì tạo sticky mới", () => {
    const k = key();
    sticky(MAI, "S", 1, k);
    setStickyDeleted.set(MAI, 1, true);
    expect(sticky(MAI, "S", 1, k)).toEqual({ ok: false, error: "sticky_deleted" });
    expect(getBoard.get(MAI).stickies).toEqual([]);
    expect(sticky(MAI, "S")).toMatchObject({ ok: true, sticky: { id: 2 } });
  });
});

const titlesOf = (userId: number, name: string) => getBoard.get(userId).stickies.find((s) => s.name === name)!.tasks.map((t) => t.title);
const namesOf = (userId: number) => getBoard.get(userId).stickies.map((s) => s.name);
const OK = { ok: true } as const;

describe("146 PlaceTask", () => {
  let s: number;
  let t: number;
  let a: number;
  let b: number;
  let c: number;
  beforeEach(() => {
    s = stickyId(MAI, "S");
    t = stickyId(MAI, "T");
    [a, b, c] = [taskId(MAI, s, "A"), taskId(MAI, s, "B"), taskId(MAI, s, "C")];
  });

  it("đặt trước mốc và cuối; gửi lại cùng lệnh cho cùng thứ tự; trong UnitOfWork", () => {
    const before = runs;
    expect(placeTask.place(MAI, c, s, a)).toEqual(OK);
    expect(runs).toBe(before + 1);
    expect(titlesOf(MAI, "S")).toEqual(["C", "A", "B"]);
    expect(placeTask.place(MAI, c, s, a)).toEqual(OK);
    expect(titlesOf(MAI, "S")).toEqual(["C", "A", "B"]);
    expect(placeTask.place(MAI, c, s, null)).toEqual(OK);
    expect(placeTask.place(MAI, c, s, null)).toEqual(OK);
    expect(titlesOf(MAI, "S")).toEqual(["A", "B", "C"]);
  });

  it.each([
    ["trước A", "trước", ["C", "A", "B"]],
    ["A xuống cuối", "cuối", ["B", "C", "A"]],
  ])("xoá B, %s, hoàn tác B: đúng chỗ", (_label, way, expected) => {
    setTaskDeleted.set(MAI, b, true);
    expect(way === "trước" ? placeTask.place(MAI, c, s, a) : placeTask.place(MAI, a, s, null)).toEqual(OK);
    setTaskDeleted.set(MAI, b, false);
    expect(titlesOf(MAI, "S")).toEqual(expected);
    const positions = getBoard.get(MAI).stickies[0]!.tasks.map((x) => x.position);
    expect(new Set(positions).size).toBe(positions.length);
  });

  it("chuyển sang sticky khác giữ id, createdAt; về cuối hoặc trước mốc", () => {
    const x = taskId(MAI, t, "X");
    const moved = repository.findTask(MAI, a)!;
    expect(placeTask.place(MAI, a, t, null)).toEqual(OK);
    expect(titlesOf(MAI, "T")).toEqual(["X", "A"]);
    expect(titlesOf(MAI, "S")).toEqual(["B", "C"]);
    expect(repository.findTask(MAI, a)).toMatchObject({ id: a, stickyId: t, createdAt: moved.createdAt, clientKey: moved.clientKey });
    expect(placeTask.place(MAI, b, t, x)).toEqual(OK);
    expect(titlesOf(MAI, "T")).toEqual(["B", "X", "A"]);
  });

  it("mốc đã xong vẫn đặt được; mốc đã xoá, ở sticky khác hay không tồn tại → place_changed", () => {
    setDone.set(MAI, b, true);
    expect(placeTask.place(MAI, c, s, b)).toEqual(OK);
    setDone.set(MAI, b, false);
    expect(titlesOf(MAI, "S")).toEqual(["A", "C", "B"]);
    const x = taskId(MAI, t, "X");
    setTaskDeleted.set(MAI, b, true);
    for (const anchor of [b, x, 999]) expect(placeTask.place(MAI, c, s, anchor)).toEqual({ ok: false, error: "place_changed" });
    expect(titlesOf(MAI, "S")).toEqual(["A", "C"]);
  });

  it("trước chính nó → invalid_input; thứ đã xoá hay của người khác → không tìm thấy", () => {
    expect(placeTask.place(MAI, a, s, a)).toEqual({ ok: false, error: "invalid_input" });
    expect(placeTask.place(AN, a, s, null)).toEqual({ ok: false, error: "task_not_found" });
    const other = stickyId(AN, "Của An");
    expect(placeTask.place(MAI, a, other, null)).toEqual({ ok: false, error: "sticky_not_found" });
    setStickyDeleted.set(MAI, t, true);
    expect(placeTask.place(MAI, a, t, null)).toEqual({ ok: false, error: "sticky_not_found" });
    setTaskDeleted.set(MAI, a, true);
    expect(placeTask.place(MAI, a, s, null)).toEqual({ ok: false, error: "task_not_found" });
  });

  it("đích đủ 200 việc chưa xong → task_limit; trong cùng sticky và việc đã xong thì không bị chặn", () => {
    for (let i = 0; i < 200; i++) taskId(MAI, t, `đầy ${i}`);
    expect(placeTask.place(MAI, a, t, null)).toEqual({ ok: false, error: "task_limit" });
    expect(titlesOf(MAI, "S")).toEqual(["A", "B", "C"]);
    setDone.set(MAI, a, true);
    expect(placeTask.place(MAI, a, t, null)).toEqual(OK);
    setDone.set(MAI, a, false);
    expect(repository.countOpenTasks(MAI, t)).toBe(201);
    expect(placeTask.place(MAI, a, t, repository.listTasksOfSticky(MAI, t)[0]!.id)).toEqual(OK);
    expect(titlesOf(MAI, "T")[0]).toBe("A");
  });
});

describe("146 PlaceSticky", () => {
  let s: number;
  let t: number;
  let u: number;
  beforeEach(() => {
    [s, t, u] = [stickyId(MAI, "S"), stickyId(MAI, "T"), stickyId(MAI, "U")];
  });

  it("đặt trước mốc và cuối; gửi lại cho cùng thứ tự; sticky mới đứng cuối", () => {
    expect(placeSticky.place(MAI, u, s)).toEqual(OK);
    expect(placeSticky.place(MAI, u, s)).toEqual(OK);
    expect(namesOf(MAI)).toEqual(["U", "S", "T"]);
    expect(placeSticky.place(MAI, u, null)).toEqual(OK);
    expect(namesOf(MAI)).toEqual(["S", "T", "U"]);
    placeSticky.place(MAI, t, s);
    stickyId(MAI, "V");
    expect(namesOf(MAI)).toEqual(["T", "S", "U", "V"]);
  });

  it("xoá T, đổi chỗ S và U, hoàn tác T: đúng chỗ", () => {
    setStickyDeleted.set(MAI, t, true);
    placeSticky.place(MAI, u, s);
    setStickyDeleted.set(MAI, t, false);
    expect(namesOf(MAI)).toEqual(["U", "S", "T"]);
  });

  it("mốc đã xoá, của người khác → place_changed; thứ đã xoá hay của người khác → 404; trước chính nó → invalid_input", () => {
    const other = stickyId(AN, "Của An");
    expect(placeSticky.place(MAI, s, other)).toEqual({ ok: false, error: "place_changed" });
    expect(placeSticky.place(MAI, other, null)).toEqual({ ok: false, error: "sticky_not_found" });
    expect(placeSticky.place(MAI, s, s)).toEqual({ ok: false, error: "invalid_input" });
    setStickyDeleted.set(MAI, t, true);
    expect(placeSticky.place(MAI, s, t)).toEqual({ ok: false, error: "place_changed" });
    expect(placeSticky.place(MAI, t, null)).toEqual({ ok: false, error: "sticky_not_found" });
    expect(namesOf(MAI)).toEqual(["S", "U"]);
    expect(namesOf(AN)).toEqual(["Của An"]);
  });
});
