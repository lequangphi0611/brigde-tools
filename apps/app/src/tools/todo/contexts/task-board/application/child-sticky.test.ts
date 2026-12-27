import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteTaskBoardRepository } from "../infrastructure/sqlite-task-board-repository.ts";
import { SqliteSignalRepository } from "../infrastructure/sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { GetBoard } from "./get-board.ts";
import { MoveSticky } from "./move-sticky.ts";
import { SetBoardLayout } from "./set-board-layout.ts";
import { OpenChildSticky } from "./open-child-sticky.ts";
import { PlaceSticky } from "./place-sticky.ts";
import { PlaceTask } from "./place-task.ts";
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
  let placeTask: PlaceTask;
  let setStickyDeleted: SetStickyDeleted;
  let move: MoveSticky;
  let setLayout: SetBoardLayout;
  let repository: TaskBoardRepository;

  beforeEach(() => {
    db = openDatabase(":memory:");
    runMigrations(db, loadMigrations());
    repository = makeRepository();
    const deps = { repository, todayRepository: new SqliteTodayRepository(db),
    signalRepository: new SqliteSignalRepository(db), unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => new Date(AT) } };
    getBoard = new GetBoard(deps);
    addSticky = new AddSticky(deps);
    addTask = new AddTask(deps);
    open = new OpenChildSticky(deps);
    setDone = new SetTaskDone(deps);
    setTaskDeleted = new SetTaskDeleted(deps);
    placeSticky = new PlaceSticky(deps);
    placeTask = new PlaceTask(deps);
    setStickyDeleted = new SetStickyDeleted(deps);
    move = new MoveSticky(deps);
    setLayout = new SetBoardLayout(deps);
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

  const tasksOf = () => getBoard.get(MAI).stickies.flatMap((x) => x.tasks);
  const isDone = (id: number) => tasksOf().find((t) => t.id === id)!.doneAt !== null;
  const tick = (id: number, done = true) => setDone.set(MAI, id, done);
  /** A → sticky con (B) → sticky con (C), trong sticky chủ đề S. */
  function chain() {
    const s = stickyId("S");
    const a = taskId(s);
    const childA = childId(a);
    const b = taskId(childA);
    const childB = childId(b);
    const c = taskId(childB);
    return { s, a, childA, b, childB, c };
  }
  const tickAll = (t: { a: number; b: number; c: number }) => [t.c, t.b, t.a].forEach((id) => tick(id));
  const states = (t: { a: number; b: number; c: number }) => [isDone(t.a), isDone(t.b), isDone(t.c)];

  it("AC-5: còn việc con chưa xong thì không tick được; việc con xong hết hay sticky con trống thì được", () => {
    const t = chain();
    expect(tick(t.b)).toEqual({ ok: false, error: "subtasks_open" });
    expect(tick(t.a)).toEqual({ ok: false, error: "subtasks_open" });
    tickAll(t);
    expect(states(t)).toEqual([true, true, true]);
    expect(tick(t.a)).toMatchObject({ ok: true });
    expect(order()).toHaveLength(3);
    const empty = taskId(t.s);
    childId(empty);
    expect(tick(empty)).toMatchObject({ ok: true });
  });

  it("AC-6: bỏ tick, ghi việc, hoàn tác việc, chuyển việc chưa xong vào đều mở lại các việc gốc phía trên", () => {
    const t = chain();
    tickAll(t);
    tick(t.c, false);
    expect(states(t)).toEqual([false, false, false]);

    tickAll(t);
    taskId(t.childB);
    expect(states(t)).toEqual([false, false, true]);

    const extra = taskId(t.childB);
    setTaskDeleted.set(MAI, extra, true);
    tasksOf().filter((x) => x.doneAt === null && x.id !== t.a && x.id !== t.b).forEach((x) => tick(x.id));
    tickAll(t);
    setTaskDeleted.set(MAI, extra, false);
    expect(states(t)).toEqual([false, false, true]);

    tick(extra);
    tickAll(t);
    const outside = taskId(t.s);
    expect(placeTask.place(MAI, outside, t.childB, null)).toEqual({ ok: true });
    expect(states(t)).toEqual([false, false, true]);
  });

  it("AC-6: việc đã xong đến dưới việc gốc đã xong thì không mở lại; dừng ở việc gốc đang chưa xong; giới hạn 200 không chặn", () => {
    const t = chain();
    tickAll(t);
    const done = taskId(t.s);
    tick(done);
    placeTask.place(MAI, done, t.childB, null);
    setTaskDeleted.set(MAI, done, true);
    setTaskDeleted.set(MAI, done, false);
    expect(states(t)).toEqual([true, true, true]);
    for (let i = 0; i < 200; i++) taskId(t.childA);
    expect(states(t)).toEqual([false, true, true]);
    tick(t.c, false);
    expect(states(t)).toEqual([false, false, false]);
  });

  it("AC-9, AC-10: xoá và hoàn tác sticky con, cả nhánh đi theo; việc đã xoá riêng vẫn đã xoá", () => {
    const t = chain();
    const gone = taskId(t.childA);
    setTaskDeleted.set(MAI, gone, true);
    const before = getBoard.get(MAI).stickies;
    expect(setStickyDeleted.set(MAI, t.childA, true)).toEqual({ ok: true });
    expect(order()).toEqual([t.s]);
    // Sticky bên dưới đã khỏi bảng vì tầng trên bị xoá: xoá nó như không tồn tại.
    expect(setStickyDeleted.set(MAI, t.childB, true)).toEqual({ ok: false, error: "sticky_not_found" });
    expect(setStickyDeleted.set(MAI, t.childA, true)).toEqual({ ok: true });
    expect(setStickyDeleted.set(MAI, t.childA, false)).toEqual({ ok: true });
    expect(getBoard.get(MAI).stickies).toEqual(before);
  });

  it("AC-6, AC-10: hoàn tác sticky con còn việc chưa xong mở lại việc gốc đã tick trong lúc đó", () => {
    const t = chain();
    setStickyDeleted.set(MAI, t.childA, true);
    expect(tick(t.a)).toMatchObject({ ok: true });
    setStickyDeleted.set(MAI, t.childA, false);
    expect(isDone(t.a)).toBe(false);
  });

  it("AC-10: hoàn tác sticky con khi việc gốc đã xoá, hay đang có sticky con khác, bị từ chối", () => {
    const t = chain();
    setStickyDeleted.set(MAI, t.childB, true);
    setTaskDeleted.set(MAI, t.a, true);
    expect(setStickyDeleted.set(MAI, t.childB, false)).toEqual({ ok: false, error: "parent_deleted" });
    setTaskDeleted.set(MAI, t.a, false);
    const other = childId(t.b);
    expect(setStickyDeleted.set(MAI, t.childB, false)).toEqual({ ok: false, error: "child_sticky_exists" });
    expect(order()).toEqual([t.s, t.childA, other]);
  });

  it("AC-10: khôi phục sticky con không xét trần 20", () => {
    const s = stickyId("S");
    const child = childId(taskId(s));
    setStickyDeleted.set(MAI, child, true);
    for (let i = 1; i < 20; i++) stickyId(`T${i}`);
    expect(setStickyDeleted.set(MAI, child, false)).toEqual({ ok: true });
  });

  it("AC-11: chuyển việc gốc thì nhánh đi theo; vào nhánh của chính nó bị từ chối, kể cả hai lệnh chéo nhau", () => {
    const t = chain();
    const other = stickyId("T");
    expect(placeTask.place(MAI, t.a, t.childA, null)).toEqual({ ok: false, error: "own_branch" });
    expect(placeTask.place(MAI, t.a, t.childB, null)).toEqual({ ok: false, error: "own_branch" });
    expect(placeTask.place(MAI, t.a, other, null)).toEqual({ ok: true });
    expect(order()).toHaveLength(4);
    const d = taskId(t.s);
    const childD = childId(d);
    expect(placeTask.place(MAI, t.a, childD, null)).toEqual({ ok: true });
    expect(placeTask.place(MAI, d, t.childB, null)).toEqual({ ok: false, error: "own_branch" });
    expect(order()).toHaveLength(5);
  });

  // 158: web tự ẩn sticky con đã đóng, nên GET vẫn trả nó đủ việc và đủ số đã xong (tiến độ, nhãn Hôm nay, "Hiện lại").
  it("158 AC-5: việc gốc đã xong thì GET vẫn trả sticky con đã đóng của mọi tầng, đủ tiến độ", () => {
    const t = chain();
    tickAll(t);
    for (let i = 0; i < 25; i++) tick(taskId(t.s));
    const byId = new Map(getBoard.get(MAI).stickies.map((x) => [x.id, x]));
    expect(byId.get(t.childA)).toMatchObject({ parent: { kind: "task", id: t.a }, doneCount: 1, tasks: [{ id: t.b }] });
    expect(byId.get(t.childB)).toMatchObject({ parent: { kind: "task", id: t.b }, doneCount: 1, tasks: [{ id: t.c }] });
    expect(tasksOf().map((x) => x.id)).toContain(t.a);
  });

  describe("159 bảng tự do", () => {
    const spots = () => Object.fromEntries(getBoard.get(MAI).stickies.map((x) => [x.id, x.spot]));
    const spotOf = (id: number) => repository.findStickyIncludingDeleted(MAI, id)!.spot;
    const at = (stickyId: number, x: number, y: number) => ({ stickyId, spot: { x, y } });
    const free = (...list: Array<ReturnType<typeof at>>) => expect(setLayout.set(MAI, { layout: "free", spots: list })).toEqual({ ok: true });
    const add = (name: string, spot?: { x: number; y: number }) => {
      const out = addSticky.add(MAI, { name, color: 1, clientKey: key(), ...(spot ? { spot } : {}) });
      if (!out.ok) throw new Error(out.error);
      return out.sticky;
    };
    const openAt = (task: number, spot?: { x: number; y: number }) => {
      const out = open.open(MAI, task, spot);
      if (!out.ok) throw new Error(out.error);
      return out.sticky;
    };

    it("AC-11: lần đầu là lưới, chưa có toạ độ; tạo kèm spot lúc là lưới thì bỏ qua", () => {
      const s = add("S", { x: 5, y: 5 });
      expect(s.spot).toBeNull();
      expect(openAt(taskId(s.id), { x: 9, y: 9 }).spot).toBeNull();
      expect(getBoard.get(MAI).layout).toBe("grid");
    });

    it("sang tự do: ghi chỗ gửi lên, cấp chỗ cho sticky không nhắc tới (chủ đề chứa việc gốc trước, sticky con sau), không đổi position", () => {
      const s = stickyId("S");
      const child = childId(taskId(s));
      const t = stickyId("T");
      const positions = getBoard.get(MAI).stickies.map((x) => [x.id, x.position]);
      free(at(t, 0, 0));
      expect(getBoard.get(MAI).layout).toBe("free");
      expect(spots()).toEqual({ [t]: { x: 0, y: 0 }, [s]: { x: 0, y: 67 }, [child]: { x: 296, y: 115 } });
      expect(getBoard.get(MAI).stickies.map((x) => [x.id, x.position])).toEqual(positions);
    });

    it("sticky đã xoá và trong nhánh đã xoá vẫn lưu toạ độ, hoàn tác về đúng chỗ", () => {
      const s = stickyId("S");
      const p = taskId(s);
      const child = childId(p);
      const t = stickyId("T");
      setStickyDeleted.set(MAI, t, true);
      setTaskDeleted.set(MAI, p, true);
      free(at(s, 0, 0), at(child, 400, 10), at(t, 700, 20));
      setStickyDeleted.set(MAI, t, false);
      setTaskDeleted.set(MAI, p, false);
      expect(spots()).toEqual({ [s]: { x: 0, y: 0 }, [child]: { x: 400, y: 10 }, [t]: { x: 700, y: 20 } });
    });

    it("sticky không tồn tại hay của người khác → cả lệnh bị từ chối; lặp, toạ độ sai → invalid_input; không ghi gì", () => {
      const s = stickyId("S");
      const other = stickyId("Của An", AN);
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, 0, 0), at(other, 0, 0)] })).toEqual({ ok: false, error: "sticky_not_found" });
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, 0, 0), at(999, 0, 0)] })).toEqual({ ok: false, error: "sticky_not_found" });
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, 0, 0), at(s, 1, 1)] })).toEqual({ ok: false, error: "invalid_input" });
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, -1, 0)] })).toEqual({ ok: false, error: "invalid_input" });
      expect([getBoard.get(MAI).layout, spotOf(s), repository.findStickyIncludingDeleted(AN, other)!.spot]).toEqual(["grid", null, null]);
    });

    it("bảng đang tự do thì không nhận xếp cả bảng (layout_changed); xếp gọn giữ mọi toạ độ, về chỗ cũ; đổi kiểu lặp lại được", () => {
      const s = stickyId("S");
      free(at(s, 40, 60));
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, 0, 0)] })).toEqual({ ok: false, error: "layout_changed" });
      expect(spotOf(s)).toEqual({ x: 40, y: 60 });
      expect(setLayout.set(MAI, { layout: "free" })).toEqual({ ok: true });
      expect(setLayout.set(MAI, { layout: "grid" })).toEqual({ ok: true });
      expect(setLayout.set(MAI, { layout: "grid" })).toEqual({ ok: true });
      expect([getBoard.get(MAI).layout, spotOf(s)]).toEqual(["grid", { x: 40, y: 60 }]);
      expect(setLayout.set(MAI, { layout: "free" })).toEqual({ ok: true });
      expect([getBoard.get(MAI).layout, spotOf(s)]).toEqual(["free", { x: 40, y: 60 }]);
    });

    it("AC-12: sticky tạo lúc đang lưới giữ chỗ được cấp khi về tự do; sticky tạo sau lần xếp cũ giữ chỗ đang đứng", () => {
      const s = stickyId("S");
      free(at(s, 0, 0));
      const t = add("T", { x: 600, y: 8 }).id;
      setLayout.set(MAI, { layout: "grid" });
      const u = stickyId("U");
      expect(spotOf(u)).toBeNull();
      expect(setLayout.set(MAI, { layout: "free", spots: [at(s, 10, 10)] })).toEqual({ ok: true });
      expect(spots()).toEqual({ [s]: { x: 10, y: 10 }, [t]: { x: 600, y: 8 }, [u]: { x: 0, y: 77 } });
    });

    it("đổi kiểu bảng của người này không đổi bảng của người khác", () => {
      stickyId("S");
      const other = stickyId("Của An", AN);
      setLayout.set(MAI, { layout: "free" });
      expect([getBoard.get(AN).layout, repository.findStickyIncludingDeleted(AN, other)!.spot]).toEqual(["grid", null]);
    });

    it("dời: chỉ ghi sticky đó; bảng là lưới → layout_changed; của người khác, không tồn tại, đã xoá, trong nhánh đã xoá → sticky_not_found", () => {
      const s = stickyId("S");
      const p = taskId(s);
      const child = childId(p);
      const t = stickyId("T");
      expect(move.move(MAI, s, { x: 1, y: 1 })).toEqual({ ok: false, error: "layout_changed" });
      expect(spotOf(s)).toBeNull();
      free(at(s, 0, 0), at(child, 300, 0), at(t, 600, 0));
      expect(move.move(MAI, s, { x: 8, y: 9 })).toEqual({ ok: true });
      expect(spots()).toEqual({ [s]: { x: 8, y: 9 }, [child]: { x: 300, y: 0 }, [t]: { x: 600, y: 0 } });
      expect(move.move(MAI, s, { x: 0.5, y: 0 })).toEqual({ ok: false, error: "invalid_input" });
      setStickyDeleted.set(MAI, t, true);
      setTaskDeleted.set(MAI, p, true);
      for (const [user, id] of [[AN, s], [MAI, 999], [MAI, t], [MAI, child]] as const) expect(move.move(user, id, { x: 2, y: 2 })).toEqual({ ok: false, error: "sticky_not_found" });
      expect([spotOf(s), spotOf(t), spotOf(child)]).toEqual([{ x: 8, y: 9 }, { x: 600, y: 0 }, { x: 300, y: 0 }]);
    });

    it("AC-6: tạo không kèm chỗ thì server cấp; kèm chỗ thì dùng; trả sticky đã có thì bỏ qua", () => {
      const s = stickyId("S");
      const p = taskId(s);
      free(at(s, 0, 0));
      expect(add("T").spot).toEqual({ x: 0, y: 67 });
      expect(openAt(p).spot).toEqual({ x: 296, y: 48 });
      expect(openAt(p, { x: 1, y: 1 }).spot).toEqual({ x: 296, y: 48 });
      expect(add("U", { x: 900, y: 3 }).spot).toEqual({ x: 900, y: 3 });
      expect(openAt(taskId(s), { x: 0, y: 500 }).spot).toEqual({ x: 0, y: 500 });
      const clientKey = key();
      addSticky.add(MAI, { name: "V", color: 1, clientKey, spot: { x: 7, y: 700 } });
      expect(addSticky.add(MAI, { name: "V", color: 1, clientKey, spot: { x: 9, y: 900 } })).toMatchObject({ ok: true, sticky: { spot: { x: 7, y: 700 } } });
      expect(addSticky.add(MAI, { name: "W", color: 1, clientKey: key(), spot: { x: -1, y: 0 } })).toEqual({ ok: false, error: "invalid_input" });
      expect(open.open(MAI, p, { x: 0, y: 20001 })).toEqual({ ok: false, error: "invalid_input" });
    });

    it("AC-10: sticky chưa từng có toạ độ (xoá từ trước lần xếp) được cấp chỗ khi hoàn tác sticky hay hoàn tác việc", () => {
      const s = stickyId("S");
      const p = taskId(s);
      const child = childId(p);
      const t = stickyId("T");
      setStickyDeleted.set(MAI, t, true);
      setTaskDeleted.set(MAI, p, true);
      free(at(s, 0, 0));
      expect([spotOf(t), spotOf(child)]).toEqual([null, null]);
      setStickyDeleted.set(MAI, t, false);
      expect(spotOf(t)).toEqual({ x: 0, y: 67 });
      setTaskDeleted.set(MAI, p, false);
      expect(spotOf(child)).toEqual({ x: 296, y: 48 });
    });
  });
});
