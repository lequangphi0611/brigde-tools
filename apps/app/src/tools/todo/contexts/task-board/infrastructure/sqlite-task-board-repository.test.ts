import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AddSticky } from "../application/add-sticky.ts";
import { AddTask } from "../application/add-task.ts";
import { GetBoard } from "../application/get-board.ts";
import { PlaceTask } from "../application/place-task.ts";
import type { TaskBoardRepository } from "../application/task-board-repository.port.ts";
import { InMemoryTaskBoardRepository } from "../application/testing/in-memory-task-board-repository.ts";
import { SetTaskDone } from "../application/set-task-done.ts";
import { SqliteTaskBoardRepository } from "./sqlite-task-board-repository.ts";
import { SqliteSignalRepository } from "./sqlite-signal-repository.ts";
import { SqliteTodayRepository } from "./sqlite-today-repository.ts";

const MAI = 1;
const AN = 2;
const AT = "2026-12-22T01:00:00.000Z";
const KEY = (n: number) => n.toString(16).padStart(32, "0");

let db: Database;
let repository: SqliteTaskBoardRepository;

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repository = new SqliteTaskBoardRepository(db);
});
afterEach(() => db.close());

const newSticky = (userId: number, key: string, name = "S") => repository.createSticky(userId, { name, color: 2, clientKey: key, createdAt: AT });

describe("145 SqliteTaskBoardRepository", () => {
  it("tạo và đọc lại sticky, việc", () => {
    const sticky = newSticky(MAI, KEY(1), "Việc chung");
    expect(sticky).toEqual({ id: 1, name: "Việc chung", color: 2, parent: null, createdAt: AT, position: 1, deletedAt: null, spot: null });
    const task = repository.createTask(MAI, sticky.id, { title: "<b>日本語</b>", clientKey: KEY(2), createdAt: AT });
    expect(task).toEqual({ id: 1, stickyId: 1, title: "<b>日本語</b>", clientKey: KEY(2), createdAt: AT, doneAt: null, position: 1, deletedAt: null });
    expect(repository.listStickies(MAI)).toEqual([sticky]);
    expect(repository.findSticky(MAI, sticky.id)).toEqual(sticky);
    expect(repository.findStickyByClientKey(MAI, KEY(1))).toEqual(sticky);
    expect(repository.listTasks(MAI)).toEqual([task]);
    expect(repository.listTasksOfSticky(MAI, sticky.id)).toEqual([task]);
    expect(repository.findTask(MAI, task.id)).toEqual(task);
    expect(repository.findTaskByClientKey(MAI, KEY(2))).toEqual(task);
    expect(repository.countOpenTasks(MAI, sticky.id)).toBe(1);
    repository.setTaskDoneAt(MAI, task.id, AT);
    expect(repository.findTask(MAI, task.id)?.doneAt).toBe(AT);
    expect(repository.countOpenTasks(MAI, sticky.id)).toBe(0);
  });

  it("mọi câu lệnh lọc theo user_id: người khác không thấy, không ghi được (AC-15)", () => {
    const sticky = newSticky(MAI, KEY(1));
    const task = repository.createTask(MAI, sticky.id, { title: "T", clientKey: KEY(2), createdAt: AT });
    expect(repository.listStickies(AN)).toEqual([]);
    expect(repository.listTasks(AN)).toEqual([]);
    expect(repository.listTasksOfSticky(AN, sticky.id)).toEqual([]);
    expect(repository.findSticky(AN, sticky.id)).toBeNull();
    expect(repository.findStickyByClientKey(AN, KEY(1))).toBeNull();
    expect(repository.findTask(AN, task.id)).toBeNull();
    expect(repository.findTaskByClientKey(AN, KEY(2))).toBeNull();
    expect(repository.countOpenTasks(AN, sticky.id)).toBe(0);
    repository.setTaskDoneAt(AN, task.id, AT);
    expect(repository.findTask(MAI, task.id)?.doneAt).toBeNull();
    expect(() => repository.createTask(AN, sticky.id, { title: "chen", clientKey: KEY(3), createdAt: AT })).toThrow();
    expect(repository.listTasks(MAI)).toHaveLength(1);
    expect(repository.listTasks(AN)).toEqual([]);
  });

  it("use case trên SQLite: gửi lại clientKey không tạo thêm, doneAt giữ lần đầu (AC-18, AC-19)", () => {
    let now = new Date(AT);
    const deps = { repository, unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => now } };
    const addSticky = new AddSticky(deps);
    const addTask = new AddTask(deps);
    const setDone = new SetTaskDone(deps);
    const sticky = addSticky.add(MAI, { name: "S", color: 1, clientKey: KEY(1) });
    if (!sticky.ok) throw new Error(sticky.error);
    const first = addTask.add(MAI, sticky.sticky.id, { title: "A", clientKey: KEY(2) });
    if (!first.ok) throw new Error(first.error);
    expect(addTask.add(MAI, sticky.sticky.id, { title: "A", clientKey: KEY(2) })).toEqual(first);
    now = new Date("2026-12-22T03:00:00.000Z");
    setDone.set(MAI, first.task.id, true);
    now = new Date("2026-12-22T04:00:00.000Z");
    setDone.set(MAI, first.task.id, true);
    expect(addSticky.add(MAI, { name: "S", color: 1, clientKey: KEY(1) })).toMatchObject({ ok: true, sticky: { id: sticky.sticky.id, tasks: [{ id: first.task.id }] } });
    expect(new GetBoard({ ...deps, todayRepository: new SqliteTodayRepository(db), signalRepository: new SqliteSignalRepository(db) }).get(MAI).stickies[0]!.tasks).toEqual([{ ...first.task, doneAt: "2026-12-22T03:00:00.000Z" }]);
  });
});

describe("146 SqliteTaskBoardRepository: vị trí và xoá mềm", () => {
  const newTask = (stickyId: number, n: number, userId = MAI) => repository.createTask(userId, stickyId, { title: `v${n}`, clientKey: KEY(n), createdAt: AT });
  const setPosition = (table: "todo_sticky" | "todo_task", id: number, position: number) => db.raw.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).run(position, id);

  it("thêm mới đứng sau mọi hàng của phạm vi, kể cả hàng đã xoá; danh sách theo (position, id)", () => {
    const s1 = newSticky(MAI, KEY(1), "Một");
    const s2 = newSticky(MAI, KEY(2), "Hai");
    newSticky(AN, KEY(1), "Của An");
    setPosition("todo_sticky", s2.id, 9);
    repository.setStickyDeletedAt(MAI, s2.id, AT);
    const s3 = newSticky(MAI, KEY(3), "Ba");
    expect(s3.position).toBe(10);
    setPosition("todo_sticky", s1.id, 20);
    expect(repository.listStickies(MAI).map((s) => s.name)).toEqual(["Ba", "Một"]);

    const a = newTask(s1.id, 11);
    const b = newTask(s1.id, 12);
    expect([a.position, b.position]).toEqual([1, 2]);
    setPosition("todo_task", b.id, 7);
    repository.setTaskDeletedAt(MAI, b.id, AT);
    repository.setTaskDoneAt(MAI, a.id, AT);
    const c = newTask(s1.id, 13);
    expect(c.position).toBe(8);
    expect(newTask(s3.id, 14).position).toBe(1);
    setPosition("todo_task", a.id, 30);
    expect(repository.listTasks(MAI).map((t) => t.title)).toEqual(["v14", "v13", "v11"]);
    expect(repository.listTasksOfSticky(MAI, s1.id).map((t) => t.title)).toEqual(["v13", "v11"]);
  });

  it("việc đã xoá: đọc và ghi mặc định không thấy; phương thức riêng và khôi phục thấy", () => {
    const s = newSticky(MAI, KEY(1));
    const task = newTask(s.id, 2);
    repository.setTaskDeletedAt(MAI, task.id, AT);
    expect(repository.findTask(MAI, task.id)).toBeNull();
    expect(repository.listTasks(MAI)).toEqual([]);
    expect(repository.listTasksOfSticky(MAI, s.id)).toEqual([]);
    expect(repository.countOpenTasks(MAI, s.id)).toBe(0);
    repository.renameTask(MAI, task.id, "khác");
    repository.setTaskDoneAt(MAI, task.id, AT);
    const deleted = { ...task, deletedAt: AT };
    expect(repository.findTaskIncludingDeleted(MAI, task.id)).toEqual(deleted);
    expect(repository.findTaskByClientKey(MAI, KEY(2))).toEqual(deleted);
    repository.setTaskDeletedAt(MAI, task.id, null);
    expect(repository.findTask(MAI, task.id)).toEqual(task);
  });

  it("sticky đã xoá: sticky và việc của nó không hiện, không ghi được; khôi phục trả đúng như cũ", () => {
    const s = newSticky(MAI, KEY(1), "S");
    const live = newTask(s.id, 2);
    const gone = newTask(s.id, 3);
    repository.setTaskDeletedAt(MAI, gone.id, AT);
    repository.setStickyDeletedAt(MAI, s.id, AT);
    expect(repository.listStickies(MAI)).toEqual([]);
    expect(repository.findSticky(MAI, s.id)).toBeNull();
    expect(repository.listTasks(MAI)).toEqual([]);
    // 157: hai phương thức theo sticky chỉ lọc việc đã xoá; người gọi đã kiểm sticky còn trên bảng.
    expect(repository.listTasksOfSticky(MAI, s.id)).toEqual([live]);
    expect(repository.findTask(MAI, live.id)).toBeNull();
    expect(repository.countOpenTasks(MAI, s.id)).toBe(1);
    repository.updateSticky(MAI, s.id, { name: "khác", color: 5 });
    repository.renameTask(MAI, live.id, "khác");
    repository.setTaskDoneAt(MAI, live.id, AT);
    expect(() => newTask(s.id, 4)).toThrow();
    expect(repository.findStickyIncludingDeleted(MAI, s.id)).toEqual({ ...s, deletedAt: AT });
    expect(repository.findStickyByClientKey(MAI, KEY(1))).toEqual({ ...s, deletedAt: AT });
    expect(repository.findTaskIncludingDeleted(MAI, live.id)).toEqual(live);
    expect(repository.findTaskByClientKey(MAI, KEY(2))).toEqual(live);
    repository.setStickyDeletedAt(MAI, s.id, null);
    expect(repository.listStickies(MAI)).toEqual([s]);
    expect(repository.listTasks(MAI)).toEqual([live]);
  });

  it("phương thức mới cũng lọc theo user_id", () => {
    const s = newSticky(MAI, KEY(1), "S");
    const task = newTask(s.id, 2);
    expect(repository.findStickyIncludingDeleted(AN, s.id)).toBeNull();
    expect(repository.findTaskIncludingDeleted(AN, task.id)).toBeNull();
    repository.updateSticky(AN, s.id, { name: "chen", color: 5 });
    repository.renameTask(AN, task.id, "chen");
    repository.setStickyDeletedAt(AN, s.id, AT);
    repository.setTaskDeletedAt(AN, task.id, AT);
    expect(repository.listStickies(MAI)).toEqual([s]);
    expect(repository.listTasks(MAI)).toEqual([task]);
    repository.updateSticky(MAI, s.id, { name: "Mới", color: 5 });
    repository.renameTask(MAI, task.id, "Tên mới");
    expect(repository.listStickies(MAI)).toEqual([{ ...s, name: "Mới", color: 5 }]);
    expect(repository.listTasks(MAI)).toEqual([{ ...task, title: "Tên mới" }]);
  });
});

describe("146 AC-24 đặt chỗ trên SQLite", () => {
  const seed = () => {
    const s = newSticky(MAI, KEY(1), "S");
    const t = newSticky(MAI, KEY(2), "T");
    const tasks = [3, 4, 5].map((n) => repository.createTask(MAI, s.id, { title: `v${n}`, clientKey: KEY(n), createdAt: AT }));
    return { s, t, a: tasks[0]!, b: tasks[1]!, c: tasks[2]! };
  };
  const ids = (stickyId: number) => repository.listTasksOfSticky(MAI, stickyId).map((x) => x.id);
  const positions = (table: string) => (db.raw.prepare(`SELECT position FROM ${table}`).all() as Array<{ position: number }>).map((r) => r.position);

  it("dời cả hàng đã xoá và đã xong: hoàn tác về đúng chỗ, không trùng position", () => {
    const { s, a, b, c } = seed();
    repository.setTaskDeletedAt(MAI, b.id, AT);
    repository.placeTask(MAI, c.id, s.id, a.id);
    expect(ids(s.id)).toEqual([c.id, a.id]);
    repository.setTaskDeletedAt(MAI, b.id, null);
    expect(ids(s.id)).toEqual([c.id, a.id, b.id]);
    repository.setTaskDoneAt(MAI, b.id, AT);
    repository.placeTask(MAI, a.id, s.id, null);
    repository.setTaskDoneAt(MAI, b.id, null);
    expect(ids(s.id)).toEqual([c.id, b.id, a.id]);
    expect(new Set(positions("todo_task")).size).toBe(3);
  });

  it("chuyển sticky; người khác không dời được hàng của mình", () => {
    const { s, t, a, b, c } = seed();
    repository.placeTask(MAI, b.id, t.id, null);
    repository.placeTask(MAI, a.id, t.id, b.id);
    expect(ids(t.id)).toEqual([a.id, b.id]);
    expect(ids(s.id)).toEqual([c.id]);
    const before = repository.listTasks(MAI);
    repository.placeTask(AN, c.id, t.id, a.id);
    repository.placeSticky(AN, t.id, s.id);
    expect(repository.listTasks(MAI)).toEqual(before);
    expect(repository.listStickies(MAI).map((x) => x.id)).toEqual([s.id, t.id]);
  });

  it("sticky: dời cả hàng đã xoá, không trùng position", () => {
    const { s, t } = seed();
    const u = newSticky(MAI, KEY(9), "U");
    repository.setStickyDeletedAt(MAI, t.id, AT);
    repository.placeSticky(MAI, u.id, s.id);
    repository.setStickyDeletedAt(MAI, t.id, null);
    expect(repository.listStickies(MAI).map((x) => x.id)).toEqual([u.id, s.id, t.id]);
    repository.placeSticky(MAI, u.id, null);
    expect(repository.listStickies(MAI).map((x) => x.id)).toEqual([s.id, t.id, u.id]);
    expect(new Set(positions("todo_sticky")).size).toBe(3);
  });

  it("lỗi giữa chừng không để lại thứ tự dở dang", () => {
    const { s, a, c } = seed();
    db.raw.exec("CREATE TRIGGER chan BEFORE UPDATE OF sticky_id ON todo_task BEGIN SELECT RAISE(ABORT, 'chan'); END");
    const place = new PlaceTask({ repository, unitOfWork: new SqliteUnitOfWork(db) });
    const before = repository.listTasks(MAI);
    expect(() => place.place(MAI, c.id, s.id, a.id)).toThrow();
    expect(repository.listTasks(MAI)).toEqual(before);
  });
});

describe("157 SqliteTaskBoardRepository: sticky con", () => {
  const newTask = (stickyId: number, n: number) => repository.createTask(MAI, stickyId, { title: `v${n}`, clientKey: KEY(n), createdAt: AT });
  /** S(việc A) → con của A (việc B) → con của B (việc C). */
  const seed = () => {
    const s = newSticky(MAI, KEY(1), "S");
    const a = newTask(s.id, 2);
    const childA = repository.createChildSticky(MAI, a.id, AT);
    const b = newTask(childA.id, 3);
    const childB = repository.createChildSticky(MAI, b.id, AT);
    const c = newTask(childB.id, 4);
    return { s, a, childA, b, childB, c };
  };
  const ids = (rows: ReadonlyArray<{ id: number }>) => rows.map((r) => r.id);

  it("tạo, tìm, đứng cuối bảng; không có tên, màu; không thuộc danh sách chủ đề", () => {
    const { s, a, childA, childB, b, c } = seed();
    expect(childA).toEqual({ id: childA.id, parent: { kind: "task", id: a.id }, name: null, color: null, createdAt: AT, position: 2, deletedAt: null, spot: null });
    expect(repository.childStickyOf(MAI, a.id)).toEqual(childA);
    expect(repository.findSticky(MAI, childB.id)).toEqual(childB);
    expect(repository.listStickies(MAI)).toEqual([s, childA, childB]);
    expect(repository.listTopicStickies(MAI)).toEqual([s]);
    expect(ids(repository.listTasks(MAI))).toEqual([a.id, b.id, c.id]);
    expect(ids(repository.listAncestorTasks(MAI, childB.id))).toEqual([b.id, a.id]);
    expect(repository.listAncestorTasks(MAI, s.id)).toEqual([]);
    const keys = db.raw.prepare("SELECT client_key AS k FROM todo_sticky WHERE parent_task_id IS NOT NULL").all() as Array<{ k: string }>;
    expect(new Set(keys.map((r) => r.k)).size).toBe(2);
    for (const { k } of keys) expect(k).toMatch(/^[0-9a-f]{32}$/);
  });

  it("còn trên bảng đi theo cây: xoá một mắt xích thì cả nhánh không tìm được, bỏ xoá thì trở lại", () => {
    const { s, a, childA, b, childB, c } = seed();
    repository.setTaskDeletedAt(MAI, a.id, AT);
    expect(repository.listStickies(MAI)).toEqual([s]);
    expect(repository.listTasks(MAI)).toEqual([]);
    for (const id of [childA.id, childB.id]) expect(repository.findSticky(MAI, id)).toBeNull();
    expect(repository.findTask(MAI, c.id)).toBeNull();
    repository.renameTask(MAI, c.id, "khác");
    repository.setTaskDoneAt(MAI, c.id, AT);
    expect(() => newTask(childB.id, 9)).toThrow();
    expect(() => repository.createChildSticky(MAI, c.id, AT)).toThrow();
    repository.setTaskDeletedAt(MAI, a.id, null);
    expect(repository.findTask(MAI, c.id)).toEqual(c);
    repository.setStickyDeletedAt(MAI, childA.id, AT);
    expect(repository.childStickyOf(MAI, a.id)).toBeNull();
    expect(repository.findTask(MAI, b.id)).toBeNull();
    expect(repository.findSticky(MAI, childB.id)).toBeNull();
    expect(ids(repository.listTasks(MAI))).toEqual([a.id]);
  });

  it("người khác không thấy, không mở được; updateSticky không chạm sticky con", () => {
    const { a, childA, childB } = seed();
    expect(repository.childStickyOf(AN, a.id)).toBeNull();
    expect(repository.listAncestorTasks(AN, childB.id)).toEqual([]);
    expect(repository.listStickies(AN)).toEqual([]);
    expect(() => repository.createChildSticky(AN, a.id, AT)).toThrow();
    repository.updateSticky(MAI, childA.id, { name: "x", color: 1 });
    expect(repository.findSticky(MAI, childA.id)).toEqual(childA);
  });
});

describe.each([
  ["SQLite", (): TaskBoardRepository => repository],
  ["trong bộ nhớ", (): TaskBoardRepository => new InMemoryTaskBoardRepository()],
])("159 kiểu bảng và toạ độ, repository %s", (_name, make) => {
  let repo: TaskBoardRepository;
  beforeEach(() => {
    repo = make();
  });
  const create = (userId: number, key: number) => repo.createSticky(userId, { name: `S${key}`, color: 1, clientKey: KEY(key), createdAt: AT });

  it("chưa ghi gì là lưới; đổi kiểu là của riêng từng người", () => {
    expect(repo.getLayout(MAI)).toBe("grid");
    repo.setLayout(MAI, "free");
    expect([repo.getLayout(MAI), repo.getLayout(AN)]).toEqual(["free", "grid"]);
    repo.setLayout(MAI, "grid");
    repo.setLayout(MAI, "grid");
    expect(repo.getLayout(MAI)).toBe("grid");
  });

  it("toạ độ đi cùng sticky qua xoá mềm và hoàn tác; không đổi position", () => {
    const [a, b] = [create(MAI, 1), create(MAI, 2)];
    expect(a.spot).toBeNull();
    repo.setStickySpot(MAI, a.id, { x: 296, y: 0 });
    expect(repo.readBoard(MAI).stickies.map((s) => [s.id, s.position, s.spot])).toEqual([[a.id, a.position, { x: 296, y: 0 }], [b.id, b.position, null]]);
    repo.setStickyDeletedAt(MAI, a.id, AT);
    repo.setStickySpot(MAI, a.id, { x: 5, y: 6 });
    repo.setStickyDeletedAt(MAI, a.id, null);
    repo.placeSticky(MAI, a.id, null);
    expect(repo.findSticky(MAI, a.id)?.spot).toEqual({ x: 5, y: 6 });
  });

  it("không ghi được toạ độ vào sticky của người khác", () => {
    const a = create(MAI, 1);
    repo.setStickySpot(AN, a.id, { x: 1, y: 1 });
    expect(repo.findSticky(MAI, a.id)?.spot).toBeNull();
  });
});
