import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { TaskBoardRepository } from "../application/task-board-repository.port.ts";
import type { Sticky, StickyColor, TopicSticky } from "../domain/sticky.ts";
import type { TodoTask } from "../domain/todo-task.ts";

type StickyRow = { id: number; name: string; color: number; created_at: string; position: number; deleted_at: string | null };
type TaskRow = { id: number; sticky_id: number; title: string; client_key: string; created_at: string; done_at: string | null; position: number; deleted_at: string | null };

const STICKY_COLUMNS = "id, name, color, created_at, position, deleted_at";
const TASK_COLUMNS = "id, sticky_id, title, client_key, created_at, done_at, position, deleted_at";
/** Việc còn trên bảng (146): chưa xoá và sticky của nó chưa xoá. */
const LIVE_TASK = "deleted_at IS NULL AND sticky_id IN (SELECT id FROM todo_sticky WHERE deleted_at IS NULL)";

// `color` đã qua domain lúc ghi.
const stickyOf = (row: StickyRow): TopicSticky => ({ id: row.id, parent: null, name: row.name, color: row.color as StickyColor, createdAt: row.created_at, position: row.position, deletedAt: row.deleted_at });
const taskOf = (row: TaskRow): TodoTask => ({ id: row.id, stickyId: row.sticky_id, title: row.title, clientKey: row.client_key, createdAt: row.created_at, doneAt: row.done_at, position: row.position, deletedAt: row.deleted_at });

/** Bảng `todo_sticky`, `todo_task` (migration 0043, 0044). Mọi câu lệnh lọc theo `user_id`. */
export class SqliteTaskBoardRepository implements TaskBoardRepository {
  constructor(private readonly db: Database) {}

  listStickies(userId: number): Sticky[] {
    const rows = this.db.raw.prepare(`SELECT ${STICKY_COLUMNS} FROM todo_sticky WHERE user_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(userId) as StickyRow[];
    return rows.map(stickyOf);
  }

  findSticky(userId: number, stickyId: number): Sticky | null {
    const found = this.findStickyIncludingDeleted(userId, stickyId);
    return found?.deletedAt === null ? found : null;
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
    return stickyOf(row);
  }

  updateSticky(userId: number, stickyId: number, sticky: { readonly name: string; readonly color: StickyColor }): void {
    this.db.raw.prepare("UPDATE todo_sticky SET name = ?, color = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL").run(sticky.name, sticky.color, userId, stickyId);
  }

  setStickyDeletedAt(userId: number, stickyId: number, deletedAt: string | null): void {
    this.db.raw.prepare("UPDATE todo_sticky SET deleted_at = ? WHERE user_id = ? AND id = ?").run(deletedAt, userId, stickyId);
  }

  listTasks(userId: number): TodoTask[] {
    const rows = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND ${LIVE_TASK} ORDER BY position, id`).all(userId) as TaskRow[];
    return rows.map(taskOf);
  }

  listTasksOfSticky(userId: number, stickyId: number): TodoTask[] {
    const rows = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND sticky_id = ? AND ${LIVE_TASK} ORDER BY position, id`).all(userId, stickyId) as TaskRow[];
    return rows.map(taskOf);
  }

  findTask(userId: number, taskId: number): TodoTask | null {
    const row = this.db.raw.prepare(`SELECT ${TASK_COLUMNS} FROM todo_task WHERE user_id = ? AND id = ? AND ${LIVE_TASK}`).get(userId, taskId) as TaskRow | undefined;
    return row === undefined ? null : taskOf(row);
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
    const row = this.db.raw.prepare(`SELECT COUNT(*) AS n FROM todo_task WHERE user_id = ? AND sticky_id = ? AND done_at IS NULL AND ${LIVE_TASK}`).get(userId, stickyId) as { n: number };
    return row.n;
  }

  createTask(userId: number, stickyId: number, task: { readonly title: string; readonly clientKey: string; readonly createdAt: string }): TodoTask {
    // Chỉ chèn khi sticky là của người này và còn trên bảng: không có đường ghi việc vào bảng người khác.
    const row = this.db.raw
      .prepare(
        `INSERT INTO todo_task (user_id, sticky_id, title, client_key, created_at, position)
         SELECT user_id, id, ?, ?, ?, (SELECT COALESCE(MAX(t.position), 0) + 1 FROM todo_task t WHERE t.user_id = s.user_id AND t.sticky_id = s.id)
         FROM todo_sticky s WHERE s.user_id = ? AND s.id = ? AND s.deleted_at IS NULL
         RETURNING ${TASK_COLUMNS}`,
      )
      .get(task.title, task.clientKey, task.createdAt, userId, stickyId) as TaskRow | undefined;
    if (row === undefined) throw new Error("createTask: sticky không thuộc người này");
    return taskOf(row);
  }

  renameTask(userId: number, taskId: number, title: string): void {
    this.db.raw.prepare(`UPDATE todo_task SET title = ? WHERE user_id = ? AND id = ? AND ${LIVE_TASK}`).run(title, userId, taskId);
  }

  setTaskDoneAt(userId: number, taskId: number, doneAt: string | null): void {
    this.db.raw.prepare(`UPDATE todo_task SET done_at = ? WHERE user_id = ? AND id = ? AND ${LIVE_TASK}`).run(doneAt, userId, taskId);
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
}
