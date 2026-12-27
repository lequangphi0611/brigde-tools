import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { SqliteSignalRepository } from "../infrastructure/sqlite-signal-repository.ts";
import { SqliteTaskBoardRepository } from "../infrastructure/sqlite-task-board-repository.ts";
import { SqliteTodayRepository } from "../infrastructure/sqlite-today-repository.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { ChooseForToday } from "./choose-for-today.ts";
import { CountOpenToday } from "./count-open-today.ts";
import { GetBoard } from "./get-board.ts";
import { OpenChildSticky } from "./open-child-sticky.ts";
import { PlaceTask } from "./place-task.ts";
import { SetStickyDeleted } from "./set-sticky-deleted.ts";
import { SetTaskDeleted } from "./set-task-deleted.ts";
import { SetTaskDone } from "./set-task-done.ts";

const MAI = 1;
const AN = 2;

let db: Database;
let now: Date;
let seq: number;

function build() {
  const repository = new SqliteTaskBoardRepository(db);
  const deps = {
    repository,
    todayRepository: new SqliteTodayRepository(db),
    signalRepository: new SqliteSignalRepository(db),
    unitOfWork: new SqliteUnitOfWork(db),
    clock: { now: () => now },
  };
  const addSticky = new AddSticky(deps);
  const addTask = new AddTask(deps);
  const open = new OpenChildSticky(deps);
  const chooser = new ChooseForToday(deps);
  const key = () => (++seq).toString(16).padStart(32, "0");
  return {
    repository,
    getBoard: new GetBoard(deps),
    count: new CountOpenToday(deps),
    setDone: new SetTaskDone(deps),
    setTaskDeleted: new SetTaskDeleted(deps),
    setStickyDeleted: new SetStickyDeleted(deps),
    placeTask: new PlaceTask(deps),
    addSticky,
    addTask,
    open,
    sticky(userId = MAI): number {
      const out = addSticky.add(userId, { name: `S${seq}`, color: 1, clientKey: key() });
      if (!out.ok) throw new Error(out.error);
      return out.sticky.id;
    },
    task(stickyId: number, userId = MAI): number {
      const out = addTask.add(userId, stickyId, { title: "việc", clientKey: key() });
      if (!out.ok) throw new Error(out.error);
      return out.task.id;
    },
    child(taskId: number): number {
      const out = open.open(MAI, taskId);
      if (!out.ok) throw new Error(out.error);
      return out.sticky.id;
    },
    choose: (id: number, day: string, chosen = true, userId = MAI) => chooser.choose(userId, { day, ref: { kind: "task", id }, chosen }),
    key,
  };
}

/** Số việc được đánh số trong dải: việc chưa xong trong `today.items` của `GetBoard`. */
function stripCount(app: ReturnType<typeof build>, userId = MAI): number {
  const board = app.getBoard.get(userId);
  const doneAt = new Map(board.stickies.flatMap((s) => s.tasks.map((t) => [t.id, t.doneAt] as const)));
  return board.today.items.filter((ref) => doneAt.get(ref.id) === null).length;
}

/** 10:00 giờ VN của `day`. */
const at = (day: string) => void (now = new Date(`${day}T10:00:00+07:00`));

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  seq = 0;
  at("2026-12-01");
});
afterEach(() => db.close());

describe("196 CountOpenToday", () => {
  it("chưa chọn gì → 0", () => {
    const app = build();
    app.task(app.sticky());
    expect(app.count.count(MAI)).toBe(0);
  });

  it("AC-7: chỉ việc chưa xong còn trên bảng và còn ở Hôm nay", () => {
    const app = build();
    const main = app.sticky();
    const [a, b, c, f, deletedRoot, keptRoot] = Array.from({ length: 6 }, () => app.task(main)) as [number, number, number, number, number, number];
    const gone = app.sticky();
    const d = app.task(gone);
    const e = app.task(app.child(deletedRoot));
    const g = app.task(app.child(keptRoot));
    for (const id of [a, b, c, d, e, f, g]) app.choose(id, "2026-12-01");
    app.setDone.set(MAI, b, true);
    app.setTaskDeleted.set(MAI, c, true);
    app.setStickyDeleted.set(MAI, gone, true);
    app.setTaskDeleted.set(MAI, deletedRoot, true);
    app.choose(f, "2026-12-01", false);

    expect(app.count.count(MAI)).toBe(2);
    expect(stripCount(app)).toBe(2);
  });

  it("AC-7: kế hoạch mà xong sớm thì không tính, bỏ tick trong ngày thì tính lại; việc gốc và việc con tính hai", () => {
    const app = build();
    at("2026-11-30");
    const main = app.sticky();
    const a = app.task(main);
    const child = app.task(app.child(a));
    app.choose(a, "2026-12-01");
    app.choose(child, "2026-12-01");
    app.setDone.set(MAI, child, true);
    at("2026-12-01");
    expect(app.count.count(MAI)).toBe(1);
    app.setDone.set(MAI, child, false);
    expect(app.count.count(MAI)).toBe(2);
  });

  it("chỉ đếm Hôm nay: việc hôm trước và kế hoạch ngày mai không tính; ngày theo Clock", () => {
    const app = build();
    const main = app.sticky();
    const [a, b] = [app.task(main), app.task(main)];
    app.choose(a, "2026-12-01");
    app.choose(a, "2026-12-02");
    app.choose(b, "2026-12-02");
    expect(app.count.count(MAI)).toBe(1);
    at("2026-12-02");
    expect(app.count.count(MAI)).toBe(2);
    at("2026-12-03");
    expect(app.count.count(MAI)).toBe(0);
  });

  it("chỉ tính việc của chính người gọi", () => {
    const app = build();
    app.choose(app.task(app.sticky()), "2026-12-01");
    expect(app.count.count(AN)).toBe(0);
  });

  it.each([1, 2, 3, 4, 5])("hạt giống %i: chuỗi thao tác ngẫu nhiên, luôn bằng số việc chưa xong trong today.items của GetBoard", (seed) => {
    const app = build();
    let state = seed;
    /** Số giả ngẫu nhiên có hạt giống (LCG), cùng hạt cho cùng chuỗi. */
    const pick = (n: number): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 4294967296) * n);
    };
    const ids = (table: "todo_sticky" | "todo_task") => (db.raw.prepare(`SELECT id FROM ${table}`).all() as Array<{ id: number }>).map((r) => r.id);
    const any = (table: "todo_sticky" | "todo_task") => {
      const all = ids(table);
      return all.length === 0 ? 0 : all[pick(all.length)]!;
    };
    const DAYS = ["2026-12-01", "2026-12-02", "2026-12-03"];
    let today = 0;
    const operations: Array<() => unknown> = [
      () => app.addSticky.add(MAI, { name: `S${seq}`, color: 1, clientKey: app.key() }),
      () => app.addTask.add(MAI, any("todo_sticky"), { title: "v", clientKey: app.key() }),
      () => app.addTask.add(MAI, any("todo_sticky"), { title: "v", clientKey: app.key() }),
      () => app.open.open(MAI, any("todo_task")),
      () => app.choose(any("todo_task"), DAYS[today]!),
      () => app.choose(any("todo_task"), DAYS[today]!),
      () => app.choose(any("todo_task"), DAYS[today]!),
      () => app.choose(any("todo_task"), DAYS[today]!, false),
      () => app.choose(any("todo_task"), DAYS[today + 1] ?? DAYS[today]!),
      () => app.setDone.set(MAI, any("todo_task"), true),
      () => app.setDone.set(MAI, any("todo_task"), false),
      () => app.setTaskDeleted.set(MAI, any("todo_task"), true),
      () => app.setTaskDeleted.set(MAI, any("todo_task"), false),
      () => app.setStickyDeleted.set(MAI, any("todo_sticky"), true),
      () => app.setStickyDeleted.set(MAI, any("todo_sticky"), false),
      () => app.placeTask.place(MAI, any("todo_task"), any("todo_sticky"), null),
    ];
    let largest = 0;
    for (let step = 0; step < 500; step++) {
      // Vài lần sang ngày mới giữa chừng.
      if (step > 0 && step % 170 === 0) today++;
      at(DAYS[today]!);
      operations[pick(operations.length)]!();
      const counted = app.count.count(MAI);
      expect([step, counted]).toEqual([step, stripCount(app)]);
      largest = Math.max(largest, counted);
    }
    expect(largest).toBeGreaterThan(1);
  }, 20_000);
});
