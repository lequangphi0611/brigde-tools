import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteTaskBoardRepository } from "../infrastructure/sqlite-task-board-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { GetBoard } from "./get-board.ts";
import { OpenChildSticky } from "./open-child-sticky.ts";
import { PlaceSticky } from "./place-sticky.ts";
import { SetStickyDeleted } from "./set-sticky-deleted.ts";
import { SetTaskDeleted } from "./set-task-deleted.ts";
import { SetTaskDone } from "./set-task-done.ts";
import type { TaskBoardRepository } from "./task-board-repository.port.ts";
import { InMemoryTaskBoardRepository } from "./testing/in-memory-task-board-repository.ts";

const MAI = 1;
const AN = 2;
const AT = "2026-12-22T01:00:00.000Z";

let db: Database;
let seq = 0;
const key = () => (++seq).toString(16).padStart(32, "0");

describe.each([
  ["SQLite", () => new SqliteTaskBoardRepository(db)],
  ["trong bộ nhớ", () => new InMemoryTaskBoardRepository()],
] satisfies Array<[string, () => TaskBoardRepository]>)("157 sticky con, repository %s", (_name, makeRepository) => {
  let getBoard: GetBoard;
  let addSticky: AddSticky;
  let addTask: AddTask;
  let open: OpenChildSticky;
  let setDone: SetTaskDone;
  let setTaskDeleted: SetTaskDeleted;
  let placeSticky: PlaceSticky;
  let setStickyDeleted: SetStickyDeleted;

  beforeEach(() => {
    db = openDatabase(":memory:");
    runMigrations(db, loadMigrations());
    const deps = { repository: makeRepository(), todayRepository: new SqliteTodayRepository(db), unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => new Date(AT) } };
    getBoard = new GetBoard(deps);
    addSticky = new AddSticky(deps);
    addTask = new AddTask(deps);
    open = new OpenChildSticky(deps);
    setDone = new SetTaskDone(deps);
    setTaskDeleted = new SetTaskDeleted(deps);
    placeSticky = new PlaceSticky(deps);
    setStickyDeleted = new SetStickyDeleted(deps);
  });
  afterEach(() => db.close());

  function stickyId(name: string, userId = MAI): number {
    const out = addSticky.add(userId, { name, color: 1, clientKey: key() });
    if (!out.ok) throw new Error(out.error);
    return out.sticky.id;
  }
  function taskId(sticky: number, userId = MAI): number {
    const out = addTask.add(userId, sticky, { title: "việc", clientKey: key() });
    if (!out.ok) throw new Error(out.error);
    return out.task.id;
  }
  function childId(task: number): number {
    const out = open.open(MAI, task);
    if (!out.ok) throw new Error(out.error);
    return out.sticky.id;
  }
  const order = () => getBoard.get(MAI).stickies.map((s) => s.id);

  it("AC-1, AC-2: mở ra sticky con trống, không tên, không màu; mở tiếp được ở tầng dưới", () => {
    const p = taskId(stickyId("S"));
    const out = open.open(MAI, p);
    expect(out).toMatchObject({ ok: true, sticky: { parent: { kind: "task", id: p }, name: null, color: null, createdAt: AT, doneCount: 0, tasks: [] } });
    let task = p;
    for (let level = 0; level < 4; level++) task = taskId(childId(task));
    expect(order()).toHaveLength(5);
    expect(getBoard.get(MAI).stickies.map((s) => s.parent === null)).toEqual([true, false, false, false, false]);
  });

  it("AC-7: mở lần nữa trả đúng sticky con đang có kèm việc; xoá rồi mở lại thì được sticky trống mới", () => {
    const p = taskId(stickyId("S"));
    const first = childId(p);
    const inner = taskId(first);
    expect(open.open(MAI, p)).toMatchObject({ ok: true, sticky: { id: first, tasks: [{ id: inner }] } });
    expect(order()).toHaveLength(2);
    expect(setStickyDeleted.set(MAI, first, true)).toEqual({ ok: true });
    const again = open.open(MAI, p);
    expect(again).toMatchObject({ ok: true, sticky: { tasks: [] } });
    expect(again.ok && again.sticky.id).not.toBe(first);
  });

  it("AC-13, AC-15, AC-16: việc đã xong, đã xoá, của người khác, không tồn tại; đang có sticky con thì việc đã xong vẫn trả nó", () => {
    const s = stickyId("S");
    const [done, gone, other] = [taskId(s), taskId(s), taskId(s)];
    setDone.set(MAI, done, true);
    expect(open.open(MAI, done)).toEqual({ ok: false, error: "task_done" });
    setTaskDeleted.set(MAI, gone, true);
    expect(open.open(MAI, gone)).toEqual({ ok: false, error: "task_not_found" });
    expect(open.open(AN, other)).toEqual({ ok: false, error: "task_not_found" });
    expect(open.open(MAI, 999)).toEqual({ ok: false, error: "task_not_found" });
    const inNhanh = taskId(childId(other));
    const id = childId(other);
    setDone.set(MAI, inNhanh, true);
    setDone.set(MAI, other, true);
    expect(open.open(MAI, other)).toMatchObject({ ok: true, sticky: { id } });
    setTaskDeleted.set(MAI, other, true);
    expect(open.open(MAI, inNhanh)).toEqual({ ok: false, error: "task_not_found" });
  });

  it("AC-14: đứng sau các sticky của cùng chủ đề, trước sticky chủ đề kế tiếp", () => {
    const s = stickyId("S");
    const t = stickyId("T");
    const [a, b] = [taskId(s), taskId(s)];
    const childA = childId(a);
    const childB = childId(b);
    const childC = childId(taskId(childA));
    expect(order()).toEqual([s, childA, childB, childC, t]);
    const childD = childId(taskId(t));
    expect(order()).toEqual([s, childA, childB, childC, t, childD]);
    // Người dùng dời sticky con ra sau T: mốc tính từ chỗ sticky chứa việc gốc đang đứng.
    placeSticky.place(MAI, childA, null);
    const e = childId(taskId(childA));
    expect(order()).toEqual([s, childB, childC, t, childD, childA, e]);
  });

  it("AC-13, AC-14: trần 20 chỉ đếm sticky chủ đề; việc gốc đã xong luôn có trong bảng", () => {
    const s = stickyId("S");
    for (let i = 1; i < 19; i++) stickyId(`T${i}`);
    const p = taskId(s);
    childId(p);
    for (let i = 0; i < 5; i++) childId(taskId(s));
    expect(addSticky.add(MAI, { name: "thứ 20", color: 1, clientKey: key() })).toMatchObject({ ok: true });
    expect(addSticky.add(MAI, { name: "thứ 21", color: 1, clientKey: key() })).toEqual({ ok: false, error: "sticky_limit" });
    childId(taskId(s));
    setDone.set(MAI, p, true);
    for (let i = 0; i < 25; i++) setDone.set(MAI, taskId(s), true);
    const topic = getBoard.get(MAI).stickies[0]!;
    expect(topic.doneCount).toBe(26);
    expect(topic.tasks.filter((t) => t.doneAt !== null)).toHaveLength(21);
    expect(topic.tasks.map((t) => t.id)).toContain(p);
  });
});
