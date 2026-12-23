import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AddSticky } from "../application/add-sticky.ts";
import { AddTask } from "../application/add-task.ts";
import { GetBoard } from "../application/get-board.ts";
import { SetTaskDone } from "../application/set-task-done.ts";
import { SqliteTaskBoardRepository } from "./sqlite-task-board-repository.ts";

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
    expect(sticky).toEqual({ id: 1, name: "Việc chung", color: 2, createdAt: AT, position: 1, deletedAt: null });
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
    expect(new GetBoard(deps).get(MAI).stickies[0]!.tasks).toEqual([{ ...first.task, doneAt: "2026-12-22T03:00:00.000Z" }]);
  });
});
