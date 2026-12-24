import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { TaskBoardRepository } from "../application/task-board-repository.port.ts";
import type { BoardLayout, Spot } from "../domain/spot.ts";
import type { ChildSticky, Sticky, StickyColor, TopicSticky } from "../domain/sticky.ts";
import type { TodoTask } from "../domain/todo-task.ts";
import { lineageOf, onBoardTree, pathOnBoard } from "../domain/tree.ts";

type StickyRow = { id: number; name: string; color: number; created_at: string; position: number; deleted_at: string | null; parent_task_id: number | null; x: number | null; y: number | null };
type TaskRow = { id: number; sticky_id: number; title: string; client_key: string; created_at: string; done_at: string | null; position: number; deleted_at: string | null };

const STICKY_COLUMNS = "id, name, color, created_at, position, deleted_at, parent_task_id, x, y";
const TASK_COLUMNS = "id, sticky_id, title, client_key, created_at, done_at, position, deleted_at";
// `color` đã qua domain lúc ghi. Sticky con ghi giá trị giữ chỗ `''`, `0` (cột NOT NULL từ 0043): không ra khỏi adapter.
function stickyOf(row: StickyRow): Sticky {
  const base = { id: row.id, createdAt: row.created_at, position: row.position, deletedAt: row.deleted_at, spot: row.x === null || row.y === null ? null : { x: row.x, y: row.y } };
  return row.parent_task_id === null
    ? { ...base, parent: null, name: row.name, color: row.color as StickyColor }
    : { ...base, parent: { kind: "task", id: row.parent_task_id }, name: null, color: null };
}
const taskOf = (row: TaskRow): TodoTask => ({ id: row.id, stickyId: row.sticky_id, title: row.title, clientKey: row.client_key, createdAt: row.created_at, doneAt: row.done_at, position: row.position, deletedAt: row.deleted_at });

/** Bảng `todo_sticky`, `todo_task`, `todo_board` (migration 0043, 0044, 0046, 0047). Mọi câu lệnh lọc theo `user_id`. */
export class SqliteTaskBoardRepository implements TaskBoardRepository {
  constructor(private readonly db: Database) {}

  listStickies(userId: number): Sticky[] {
    return this.readBoard(userId).stickies;
  }

  findSticky(userId: number, stickyId: number): Sticky | null {
    const path = this.pathOf(userId, stickyId);
    return path && pathOnBoard(path) ? path.stickies[0]! : null;
  }

  listTopicStickies(userId: number): TopicSticky[] {
    const rows = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND parent_task_id IS NULL AND deleted_at IS NULL ORDER BY position, id`).all(userId) as StickyRow[];
    return rows.map(stickyOf) as TopicSticky[];
  }

  childStickyOf(userId: number, taskId: number): ChildSticky | null {
    const row = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND parent_task_id = ? AND deleted_at IS NULL`).get(userId, taskId) as StickyRow | undefined;
    return row === undefined ? null : (stickyOf(row) as ChildSticky);
  }

  createChildSticky(userId: number, taskId: number, createdAt: string): ChildSticky {
    if (!this.findTask(userId, taskId)) throw new Error("createChildSticky: việc không còn trên bảng");
    const row = this.db.raw
      .prepare(
        `INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position, parent_task_id)
         VALUES (?, '', 0, lower(hex(randomblob(16))), ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM todo_sticky WHERE user_id = ?), ?)
         RETURNING ${STICKY_COLUMNS}`,
      )
      .get(userId, createdAt, userId, taskId) as StickyRow;
    return stickyOf(row) as ChildSticky;
  }

  listAncestorTasks(userId: number, stickyId: number): TodoTask[] {
    return this.pathOf(userId, stickyId)?.tasks ?? [];
  }

  findStickyIncludingDeleted(userId: number, stickyId: number): Sticky | null {
    const row = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND id = ?`).get(userId, stickyId) as StickyRow | undefined;
    return row === undefined ? null : stickyOf(row);
  }

  findStickyByClientKey(userId: number, clientKey: string): Sticky | null {
    const row = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND client_key = ?`).get(userId, clientKey) as StickyRow | undefined;
    return row === undefined ? null : stickyOf(row);
  }

  createSticky(userId: number, sticky: { readonly name: string; readonly color: StickyColor; readonly clientKey: string; readonly createdAt: string }): TopicSticky {
    const row = this.db.raw
      .prepare(
        `INSERT INTO todo_sticky (user_id, name, color, client_key, created_at, position)
         VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM todo_sticky WHERE user_id = ?))
         RETURNING ${STICKY_COLUMNS}`,
      )
      .get(userId, sticky.name, sticky.color, sticky.clientKey, sticky.createdAt, userId) as StickyRow;
    return stickyOf(row) as TopicSticky;
  }

  updateSticky(userId: number, stickyId: number, sticky: { readonly name: string; readonly color: StickyColor }): void {
    this.db.raw.prepare("UPDATE todo_sticky SET name = ?, color = ? WHERE user_id = ? AND id = ? AND parent_task_id IS NULL AND deleted_at IS NULL").run(sticky.name, sticky.color, userId, stickyId);
  }

  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void {
    this.db.raw.prepare("UPDATE todo_sticky SET deleted_at = ? WHERE user_id = ? AND id = ?").run(deletedAt, userId, stickyId);
  }

  listTasks(userId: number): TodoTask[] {
    return this.readBoard(userId).tasks;
  }

  listTasksOfSticky(userId: number, stickyId: number): TodoTask[] {
    const rows = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND sticky_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(userId, stickyId) as TaskRow[];
    return rows.map(taskOf);
  }

  findTask(userId: number, taskId: number): TodoTask | null {
    const task = this.findTaskIncludingDeleted(userId, taskId);
    return task && task.deletedAt === null && this.findSticky(userId, task.stickyId) ? task : null;
  }

  findTaskIncludingDeleted(userId: number, taskId: number): TodoTask | null {
    const row = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND id = ?`).get(userId, taskId) as TaskRow | undefined;
    return row === undefined ? null : taskOf(row);
  }

  findTaskByClientKey(userId: number, clientKey: string): TodoTask | null {
    const row = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND client_key = ?`).get(userId, clientKey) as TaskRow | undefined;
    return row === undefined ? null : taskOf(row);
  }

  countOpenTasks(userId: number, stickyId: number): number {
    const row = this.db.raw.prepare("SELECT COUNT(*) AS n FROM todo_task WHERE user_id = ? AND sticky_id = ? AND done_at IS NULL AND deleted_at IS NULL").get(userId, stickyId) as { n: number };
    return row.n;
  }

  createTask(userId: number, stickyId: number, task: { readonly title: string; readonly clientKey: string; readonly createdAt: string }): TodoTask {
    // Chỉ chèn khi sticky là của người này và còn trên bảng: không có đường ghi việc vào bảng người khác.
    if (!this.findSticky(userId, stickyId)) throw new Error("createTask: sticky không thuộc người này");
    const row = this.db.raw
      .prepare(
        `INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position)
         SELECT user_id, id, ?, ?, ?, (SELECT COALESCE(MAX(t.position), 0) + 1 FROM todo_task t WHERE t.user_id = s.user_id AND t.sticky_id = s.id)
         FROM todo_sticky s WHERE s.user_id = ? AND s.id = ?
         RETURNING ${TASK_COLUMNS}`,
      )
      .get(task.title, task.clientKey, task.createdAt, userId, stickyId) as TaskRow;
    return taskOf(row);
  }

  renameTask(userId: number, taskId: number, title: string): void {
    if (this.findTask(userId, taskId)) this.db.raw.prepare("UPDATE todo_task SET title = ? WHERE user_id = ? AND id = ?").run(title, userId, taskId);
  }

  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void {
    if (this.findTask(userId, taskId)) this.db.raw.prepare("UPDATE todo_task SET done_at = ? WHERE user_id = ? AND id = ?").run(doneAt, userId, taskId);
  }

  setTaskDeletedAt(userId: number, taskId: number, deletedAt: string | null): void {
    this.db.raw.prepare("UPDATE todo_task SET deleted_at = ? WHERE user_id = ? AND id = ?").run(deletedAt, userId, taskId);
  }

  placeTask(userId: number, taskId: number, stickyId: number, beforeId: number | null): void {
    const scope = "FROM todo_task WHERE user_id = ? AND sticky_id = ?";
    let position: number;
    if (beforeId === null) {
      position = (this.db.raw.prepare(`SELECT COALESCE(MAX(position), 0) + 1 AS p ${scope}`).get(userId, stickyId) as { p: number }).p;
    } else {
      const anchor = this.db.raw.prepare(`SELECT position AS p ${scope} AND id = ?`).get(userId, stickyId, beforeId) as { p: number } | undefined;
      if (anchor === undefined) return;
      position = anchor.p;
      this.db.raw.prepare("UPDATE todo_task SET position = position + 1 WHERE user_id = ? AND sticky_id = ? AND position >= ?").run(userId, stickyId, position);
    }
    // Chỉ sang sticky của chính người này.
    this.db.raw
      .prepare("UPDATE todo_task SET sticky_id = ?, position = ? WHERE user_id = ? AND id = ? AND EXISTS (SELECT 1 FROM todo_sticky WHERE user_id = ? AND id = ?)")
      .run(stickyId, position, userId, taskId, userId, stickyId);
  }

  placeSticky(userId: number, stickyId: number, beforeId: number | null): void {
    let position: number;
    if (beforeId === null) {
      position = (this.db.raw.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM todo_sticky WHERE user_id = ?").get(userId) as { p: number }).p;
    } else {
      const anchor = this.db.raw.prepare("SELECT position AS p FROM todo_sticky WHERE user_id = ? AND id = ?").get(userId, beforeId) as { p: number } | undefined;
      if (anchor === undefined) return;
      position = anchor.p;
      this.db.raw.prepare("UPDATE todo_sticky SET position = position + 1 WHERE user_id = ? AND position >= ?").run(userId, position);
    }
    this.db.raw.prepare("UPDATE todo_sticky SET position = ? WHERE user_id = ? AND id = ?").run(position, userId, stickyId);
  }

  getLayout(userId: number): BoardLayout {
    const row = this.db.raw.prepare("SELECT layout FROM todo_board WHERE user_id = ?").get(userId) as { layout: string } | undefined;
    return row?.layout === "free" ? "free" : "grid";
  }

  setLayout(userId: number, layout: BoardLayout): void {
    this.db.raw.prepare("INSERT INTO todo_board (user_id, layout) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET layout = excluded.layout").run(userId, layout);
  }

  setStickySpot(userId: number, stickyId: number, spot: Spot): void {
    this.db.raw.prepare("UPDATE todo_sticky SET x = ?, y = ? WHERE user_id = ? AND id = ?").run(spot.x, spot.y, userId, stickyId);
  }

  /** Đọc phẳng hai bảng rồi giữ phần còn trên bảng. */
  readBoard(userId: number): { stickies: Sticky[]; tasks: TodoTask[] } {
    const stickies = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(userId) as StickyRow[];
    const tasks = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(userId) as TaskRow[];
    return onBoardTree(stickies.map(stickyOf), tasks.map(taskOf));
  }

  /** Đi ngược theo khoá chính tới sticky chủ đề. */
  private pathOf(userId: number, stickyId: number) {
    return lineageOf(stickyId, (id) => this.findStickyIncludingDeleted(userId, id), (id) => this.findTaskIncludingDeleted(userId, id));
  }
}
