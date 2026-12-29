import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { VnDate } from "../../../shared/vn-date.ts";
import type { ErrorLogRepository } from "../application/error-log-repository.port.ts";
import type { AppError, AppErrorKind, ErrorDay, ErrorEvent } from "../domain/app-error.ts";

/** Trong DB, lỗi không của ai mang `user_id` 0 (`NULL` không gộp được theo khoá). */
const NOBODY = 0;
const idOf = (userId: number | null): number => userId ?? NOBODY;
const userOf = (id: number): number | null => (id === NOBODY ? null : id);

interface DayRow {
  day: VnDate;
  user_id: number;
  tool: string;
  kind: AppErrorKind;
  code: string;
  count: number;
}
interface EventRow extends DayRow {
  source: string;
  first_at: string;
  last_at: string;
}

/** Bảng `error_event`, `error_day` (migration 0054). Nơi duy nhất ngoài migration nhắc tới hai bảng này. */
export class SqliteErrorLogRepository implements ErrorLogRepository {
  constructor(private readonly db: Database) {}

  extendEvent(e: ErrorEvent, since: string): boolean {
    const row = this.db.raw
      .prepare(
        `SELECT id FROM error_event
         WHERE day = ? AND user_id = ? AND tool = ? AND kind = ? AND code = ? AND source = ? AND last_at >= ?
         ORDER BY last_at DESC, id DESC LIMIT 1`,
      )
      .get(e.day, idOf(e.userId), e.tool, e.kind, e.code, e.source, since) as { id: number } | undefined;
    if (!row) return false;
    this.db.raw.prepare("UPDATE error_event SET last_at = max(last_at, ?), count = count + ? WHERE id = ?").run(e.lastAt, e.count, row.id);
    return true;
  }

  addEvent(e: ErrorEvent): void {
    this.db.raw
      .prepare("INSERT INTO error_event (day, user_id, tool, kind, code, source, first_at, last_at, count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(e.day, idOf(e.userId), e.tool, e.kind, e.code, e.source, e.firstAt, e.lastAt, e.count);
  }

  countEvents(day: VnDate, userId: number | null): number {
    return (this.db.raw.prepare("SELECT count(*) AS n FROM error_event WHERE day = ? AND user_id = ?").get(day, idOf(userId)) as { n: number }).n;
  }

  addCount(day: VnDate, e: AppError, count: number): void {
    this.db.raw
      .prepare(
        `INSERT INTO error_day (day, user_id, tool, kind, code, count) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (day, user_id, tool, kind, code) DO UPDATE SET count = count + excluded.count`,
      )
      .run(day, idOf(e.userId), e.tool, e.kind, e.code, count);
  }

  deleteBefore(eventDay: VnDate, countDay: VnDate): void {
    this.db.raw.prepare("DELETE FROM error_event WHERE day < ?").run(eventDay);
    this.db.raw.prepare("DELETE FROM error_day WHERE day < ?").run(countDay);
  }

  eventsSince(from: VnDate): ErrorEvent[] {
    const rows = this.db.raw
      .prepare("SELECT day, user_id, tool, kind, code, source, first_at, last_at, count FROM error_event WHERE day >= ? ORDER BY last_at DESC, id DESC")
      .all(from) as unknown as EventRow[];
    return rows.map((r) => ({ ...dayOf(r), source: r.source, firstAt: r.first_at, lastAt: r.last_at }));
  }

  daysSince(from: VnDate): ErrorDay[] {
    const rows = this.db.raw
      .prepare("SELECT day, user_id, tool, kind, code, count FROM error_day WHERE day >= ? ORDER BY day DESC, user_id, tool, kind, code")
      .all(from) as unknown as DayRow[];
    return rows.map(dayOf);
  }
}

const dayOf = (r: DayRow): ErrorDay => ({ day: r.day, userId: userOf(r.user_id), tool: r.tool, kind: r.kind, code: r.code, count: r.count });
