import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../../../shared/vn-date.ts";
import type { TodayRepository } from "../application/today-repository.port.ts";
import type { ItemRef } from "../domain/item-ref.ts";
import type { TodayItem } from "../domain/today-item.ts";

type Row = { day: string; kind: string; ref_id: string; position: number; chosen_at: string; removed_at: string | null };

// `day`, `kind` đã qua domain lúc ghi.
const itemOf = (row: Row): TodayItem => ({
  day: row.day as VnDate,
  ref: { kind: row.kind as ItemRef["kind"], id: Number(row.ref_id) },
  position: row.position,
  chosenAt: row.chosen_at,
  removedAt: row.removed_at,
});

/** Một hàng theo khoá tự nhiên. */
const KEY = "user_id = ? AND day = ? AND kind = ? AND ref_id = ?";
/** `ref_id` là cột TEXT: luôn ghi và tìm bằng `String(id)` (đưa thẳng số JS vào thì SQLite lưu '12.0'). */
const keyOf = (userId: number, day: VnDate, ref: ItemRef) => [userId, day, ref.kind, String(ref.id)] as const;

/** Bảng `todo_today_item` (migration 0045). Mọi câu lệnh lọc theo `user_id`. */
export class SqliteTodayRepository implements TodayRepository {
  constructor(private readonly db: Database) {}

  listItems(userId: number, day: VnDate): TodayItem[] {
    const rows = this.db.raw
      .prepare("SELECT day, kind, ref_id, position, chosen_at, removed_at FROM todo_today_item WHERE user_id = ? AND day = ? AND removed_at IS NULL ORDER BY position")
      .all(userId, day) as Row[];
    return rows.map(itemOf);
  }

  latestDayBefore(userId: number, day: VnDate): VnDate | null {
    const row = this.db.raw.prepare("SELECT MAX(day) AS day FROM todo_today_item WHERE user_id = ? AND day < ? AND removed_at IS NULL").get(userId, day) as { day: string | null };
    return row.day as VnDate | null;
  }

  choose(userId: number, day: VnDate, ref: ItemRef, chosenAt: string): void {
    // Hàng đã bỏ ra trở lại ở cuối, giữ `chosen_at`; hàng đang có thì không đổi.
    this.db.raw
      .prepare(
        `INSERT INTO todo_today_item (user_id, day, kind, ref_id, position, chosen_at)
         VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM todo_today_item WHERE user_id = ? AND day = ?), ?)
         ON CONFLICT (user_id, day, kind, ref_id) DO UPDATE SET position = excluded.position, removed_at = NULL WHERE removed_at IS NOT NULL`,
      )
      .run(...keyOf(userId, day, ref), userId, day, chosenAt);
  }

  remove(userId: number, day: VnDate, ref: ItemRef, removedAt: string): void {
    this.db.raw.prepare(`UPDATE todo_today_item SET removed_at = ? WHERE ${KEY} AND removed_at IS NULL`).run(removedAt, ...keyOf(userId, day, ref));
  }

  place(userId: number, day: VnDate, ref: ItemRef, before: ItemRef | null): void {
    let position: number;
    if (before === null) {
      position = (this.db.raw.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM todo_today_item WHERE user_id = ? AND day = ?").get(userId, day) as { p: number }).p;
    } else {
      const anchor = this.db.raw.prepare(`SELECT position AS p FROM todo_today_item WHERE ${KEY}`).get(...keyOf(userId, day, before)) as { p: number } | undefined;
      if (anchor === undefined) return;
      position = anchor.p;
      this.db.raw.prepare("UPDATE todo_today_item SET position = position + 1 WHERE user_id = ? AND day = ? AND position >= ?").run(userId, day, position);
    }
    this.db.raw.prepare(`UPDATE todo_today_item SET position = ? WHERE ${KEY}`).run(position, ...keyOf(userId, day, ref));
  }
}
