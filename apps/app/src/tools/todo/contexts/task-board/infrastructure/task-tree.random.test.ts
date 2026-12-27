import { describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AddSticky } from "../application/add-sticky.ts";
import { AddTask } from "../application/add-task.ts";
import { MoveSticky } from "../application/move-sticky.ts";
import { SetBoardLayout } from "../application/set-board-layout.ts";
import { OpenChildSticky } from "../application/open-child-sticky.ts";
import { PlaceSticky } from "../application/place-sticky.ts";
import { PlaceTask } from "../application/place-task.ts";
import { SetStickyDeleted } from "../application/set-sticky-deleted.ts";
import { SetTaskDeleted } from "../application/set-task-deleted.ts";
import { SetTaskDone } from "../application/set-task-done.ts";
import { SqliteTaskBoardRepository } from "./sqlite-task-board-repository.ts";

const MAI = 1;
const AT = "2026-12-22T01:00:00.000Z";

/** mulberry32: cùng hạt giống cho cùng chuỗi thao tác. */
function random(seed: number) {
  let a = seed;
  return (n: number): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * n | 0;
  };
}

describe("157 AC-11, AC-17, 159 AC-10, AC-11: chuỗi thao tác ngẫu nhiên trên SQLite", () => {
  it.each([1, 2, 3, 4, 5])("hạt giống %i: không vòng; việc gốc đã xong thì sticky con không còn việc chưa xong; bảng tự do thì mọi sticky còn trên bảng có toạ độ", (seed) => {
    const db = openDatabase(":memory:");
    runMigrations(db, loadMigrations());
    const repository = new SqliteTaskBoardRepository(db);
    const deps = { repository, unitOfWork: new SqliteUnitOfWork(db), clock: { now: () => new Date(AT) } };
    const addSticky = new AddSticky(deps);
    const addTask = new AddTask(deps);
    const open = new OpenChildSticky(deps);
    const setDone = new SetTaskDone(deps);
    const setTaskDeleted = new SetTaskDeleted(deps);
    const setStickyDeleted = new SetStickyDeleted(deps);
    const placeTask = new PlaceTask(deps);
    const placeSticky = new PlaceSticky(deps);
    const move = new MoveSticky(deps);
    const setLayout = new SetBoardLayout(deps);
    const pick = random(seed);
    let key = 0;
    const nextKey = () => (++key).toString(16).padStart(32, "0");
    const rows = <T>(sql: string) => db.raw.prepare(sql).all() as T[];
    /** Một hàng bất kỳ, kể cả đã xoá hay khỏi bảng: thao tác sai phải bị từ chối chứ không làm hỏng cây. */
    const anyId = (table: "todo_sticky" | "todo_task") => {
      const all = rows<{ id: number }>(`SELECT id FROM ${table}`);
      return all.length === 0 ? 0 : all[pick(all.length)]!.id;
    };
    const boardId = (list: ReadonlyArray<{ id: number }>) => (list.length === 0 ? 0 : list[pick(list.length)]!.id);
    const task = () => (pick(4) === 0 ? anyId("todo_task") : boardId(repository.listTasks(MAI)));
    const sticky = () => (pick(4) === 0 ? anyId("todo_sticky") : boardId(repository.listStickies(MAI)));

    /** Một hàng đã xoá, để hoàn tác hay trúng đích. */
    const deletedId = (table: "todo_sticky" | "todo_task") => boardId(rows<{ id: number }>(`SELECT id FROM ${table} WHERE deleted_at IS NOT NULL`));
    /** Tick mọi việc tick được, việc ghi sau trước: tạo ra các chuỗi đã xong nhiều tầng. */
    const tickAll = () => ({ ok: [...repository.listTasks(MAI)].sort((a, b) => b.id - a.id).map((t) => setDone.set(MAI, t.id, true)).some((r) => r.ok) });

    /** Một việc chưa xong trong sticky con: xoá nó rồi việc gốc tick được, hoàn tác phải mở lại. */
    const openInChild = () => {
      const children = new Set(repository.listStickies(MAI).filter((s) => s.parent).map((s) => s.id));
      return boardId(repository.listTasks(MAI).filter((t) => t.doneAt === null && children.has(t.stickyId)));
    };

    const spot = () => ({ x: pick(1200), y: pick(600) });
    /** Nửa số lần không kèm chỗ, để server phải cấp. */
    const maybeSpot = () => (pick(2) === 0 ? undefined : spot());

    const operations: Array<[string, () => { ok: boolean }]> = [
      ["addSticky", () => addSticky.add(MAI, { name: `S${key}`, color: 1, clientKey: nextKey(), spot: maybeSpot() })],
      ["addTask", () => addTask.add(MAI, sticky(), { title: "v", clientKey: nextKey() })],
      ["addTask", () => addTask.add(MAI, sticky(), { title: "v", clientKey: nextKey() })],
      ["open", () => open.open(MAI, task(), maybeSpot())],
      ["open", () => open.open(MAI, task(), maybeSpot())],
      ["grid", () => setLayout.set(MAI, { layout: "grid" })],
      ["free", () => setLayout.set(MAI, { layout: "free" })],
      /** Như web: xếp cả bảng từ lưới, chỉ gửi một phần sticky. */
      ["free", () => setLayout.set(MAI, { layout: "free", spots: repository.listStickies(MAI).filter(() => pick(2) === 0).map((s) => ({ stickyId: s.id, spot: spot() })) })],
      ["move", () => move.move(MAI, sticky(), spot())],
      ["tick", () => setDone.set(MAI, task(), true)],
      ["tickAll", tickAll],
      ["untick", () => setDone.set(MAI, task(), false)],
      ["deleteTask", () => setTaskDeleted.set(MAI, task(), true)],
      ["restoreTask", () => setTaskDeleted.set(MAI, deletedId("todo_task"), false)],
      ["deleteTask", () => setTaskDeleted.set(MAI, openInChild(), true)],
      ["restoreTask", () => setTaskDeleted.set(MAI, deletedId("todo_task"), false)],
      ["deleteSticky", () => setStickyDeleted.set(MAI, sticky(), true)],
      ["restoreSticky", () => setStickyDeleted.set(MAI, deletedId("todo_sticky"), false)],
      ["restoreSticky", () => setStickyDeleted.set(MAI, anyId("todo_sticky"), false)],
      ["placeTask", () => placeTask.place(MAI, task(), sticky(), null)],
      ["placeTask", () => placeTask.place(MAI, task(), sticky(), null)],
      ["placeSticky", () => placeSticky.place(MAI, sticky(), pick(2) === 0 ? null : sticky())],
    ];
    const succeeded = new Map<string, number>();

    for (let step = 0; step < 600; step++) {
      const [name, run] = operations[pick(operations.length)]!;
      if (run().ok) succeeded.set(name, (succeeded.get(name) ?? 0) + 1);

      // Đi ngược từ sticky nào (kể cả đã xoá) cũng tới một sticky chủ đề: `listAncestorTasks` ném nếu gặp vòng.
      const all = rows<{ id: number; parent_task_id: number | null }>("SELECT id, parent_task_id FROM todo_sticky");
      for (const s of all) expect([step, s.id, repository.listAncestorTasks(MAI, s.id).length > 0]).toEqual([step, s.id, s.parent_task_id !== null]);
      const board = repository.listStickies(MAI);
      const tasks = repository.listTasks(MAI);
      // Đi từ trên xuống và đi ngược từng hàng cho cùng một tập còn trên bảng.
      expect(all.filter((s) => repository.findSticky(MAI, s.id)).map((s) => s.id).sort()).toEqual(board.map((s) => s.id).sort());
      expect(rows<{ id: number }>("SELECT id FROM todo_task").filter((t) => repository.findTask(MAI, t.id)).map((t) => t.id).sort()).toEqual(tasks.map((t) => t.id).sort());
      const done = new Set(tasks.filter((t) => t.doneAt !== null).map((t) => t.id));
      const broken = board.filter((s) => s.parent && done.has(s.parent.id) && repository.countOpenTasks(MAI, s.id) > 0);
      expect([step, name, broken]).toEqual([step, name, []]);
      const unplaced = repository.getLayout(MAI) === "free" ? board.filter((s) => s.spot === null).map((s) => s.id) : [];
      expect([step, name, unplaced]).toEqual([step, name, []]);
    }
    // Chuỗi đủ đa dạng: mọi loại thao tác đều có lần thành công.
    expect([...succeeded.keys()].sort()).toEqual([...new Set(operations.map(([name]) => name))].sort());
    db.close();
  }, 20_000); // Khoảng 2 giây khi máy rảnh; máy chạy song song e2e vượt mức 5 giây mặc định.
});
