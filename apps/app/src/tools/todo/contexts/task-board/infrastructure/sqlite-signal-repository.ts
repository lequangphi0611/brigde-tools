import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { SignalRepository } from "../application/signal-repository.port.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import type { PrioritySignal } from "../domain/priority-signal.ts";

type Row = { kind: string; ref_id: string; important_at: string | null; due: string | null; doing_at: string | null };

// `kind`, `due` đã qua domain lúc ghi.
const signalOf = (row: Row): PrioritySignal => ({
  ref: { kind: row.kind as ItemRef["kind"], id: Number(row.ref_id) },
  importantAt: row.important_at,
  due: row.due as VnDate | null,
  doingAt: row.doing_at,
});

const SELECT = "SELECT kind, ref_id, important_at, due, doing_at FROM todo_signal WHERE user_id = ?";
/** `ref_id` là cột TEXT: luôn ghi và tìm bằng `String(id)` (đưa thẳng số JS vào thì SQLite lưu '12.0'). */
const keyOf = (userId: number, ref: ItemRef) => [userId, ref.kind, String(ref.id)] as const;

/** Bảng `todo_signal` (migration 0051, 0052). Mọi câu lệnh lọc theo `user_id`; mỗi lần ghi chỉ đổi một cột. */
export class SqliteSignalRepository implements SignalRepository {
  constructor(private readonly db: Database) {}

  find(userId: number, ref: ItemRef): PrioritySignal | null {
    const row = this.db.raw.prepare(`${SELECT} AND kind = ? AND ref_id = ?`).get(...keyOf(userId, ref)) as Row | undefined;
    return row ? signalOf(row) : null;
  }

  list(userId: number): PrioritySignal[] {
    const rows = this.db.raw.prepare(`${SELECT} AND (important_at IS NOT NULL OR due IS NOT NULL OR doing_at IS NOT NULL) ORDER BY kind, ref_id`).all(userId) as Row[];
    return rows.map(signalOf);
  }

  setImportantAt(userId: number, ref: ItemRef, importantAt: string | null): void {
    this.upsert("important_at", userId, ref, importantAt);
  }

  setDue(userId: number, ref: ItemRef, due: VnDate | null): void {
    this.upsert("due", userId, ref, due);
  }

  setDoingAt(userId: number, ref: ItemRef, doingAt: string | null): void {
    this.upsert("doing_at", userId, ref, doingAt);
  }

  private upsert(column: "important_at" | "due" | "doing_at", userId: number, ref: ItemRef, value: string | null): void {
    this.db.raw
      .prepare(`INSERT INTO todo_signal (user_id, kind, ref_id, ${column}) VALUES (?, ?, ?, ?) ON CONFLICT (user_id, kind, ref_id) DO UPDATE SET ${column} = excluded.${column}`)
      .run(...keyOf(userId, ref), value);
  }
}
