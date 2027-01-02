import { z } from "zod";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { DraftDayWrite, DraftRepository } from "../application/draft-repository.port.ts";
import type { VnDate } from "../domain/vn-date.ts";
import type { AiOrigin, DraftEntry, TicketSource } from "../domain/worklog-draft.ts";

/**
 * Hình dạng của cột `ai_origin` (095 D-2): chỉ kiểm cấu trúc (không chạy lại luật nghiệp vụ hiện hành), sai → `StorageError("corrupt")`.
 */
const aiEntrySchema = z
  .object({
    date: z.string(),
    logTicket: z.string().nullable(),
    workRef: z.string().nullable(),
    durationMinutes: z.number().nullable(),
    description: z.string(),
  })
  .strict();
const aiOriginSchema = z
  .object({
    userText: z.string(),
    aiEntry: aiEntrySchema,
    ruleSetId: z.number().nullable(),
    ruleVersion: z.number().nullable(),
    model: z.string().nullable(),
    at: z.string(),
    // 099 D-2: vắng ở JSON 095 (hợp lệ); có mà hỏng → corrupt.
    firstProposal: z
      .object({ userText: z.string(), aiEntry: aiEntrySchema, ruleSetId: z.number().nullable(), ruleVersion: z.number().nullable() })
      .strict()
      .optional(),
  })
  .strict();

/** Đọc cột `ai_origin` (dùng chung với `worklog_logged_entry`, 096 D-10). `column` chỉ để báo lỗi. */
export function aiOriginOf(raw: string | null, column = "worklog_draft_entry.ai_origin"): AiOrigin | null {
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new StorageError("corrupt", `${column} không phải JSON`);
  }
  const shaped = aiOriginSchema.safeParse(json);
  if (!shaped.success) throw new StorageError("corrupt", `${column} sai cấu trúc`);
  return shaped.data as AiOrigin;
}

const aiEntryJson = (e: AiOrigin["aiEntry"]) => ({ date: e.date, logTicket: e.logTicket, workRef: e.workRef, durationMinutes: e.durationMinutes, description: e.description });

/** JSON lưu của `aiOrigin`: đúng thứ tự khoá của schema; `firstProposal` (099) chỉ ghi khi có. */
export function aiOriginJson(origin: AiOrigin | null): string | null {
  if (origin === null) return null;
  const first = origin.firstProposal;
  return JSON.stringify({
    userText: origin.userText,
    aiEntry: aiEntryJson(origin.aiEntry),
    ruleSetId: origin.ruleSetId,
    ruleVersion: origin.ruleVersion,
    model: origin.model,
    at: origin.at,
    ...(first === undefined
      ? {}
      : { firstProposal: { userText: first.userText, aiEntry: aiEntryJson(first.aiEntry), ruleSetId: first.ruleSetId, ruleVersion: first.ruleVersion } }),
  });
}

type EntryRow = {
  id: number;
  date: string;
  position: number;
  log_ticket: string | null;
  work_ref: string | null;
  duration_minutes: number | null;
  description: string;
  ticket_source: string | null;
  ai_origin: string | null;
  date_guessed: number;
  held: number;
  uncertain: number;
  uncertain_ticket: string | null;
};

const ENTRY_COLUMNS = "id, date, position, log_ticket, work_ref, duration_minutes, description, ticket_source, ai_origin, date_guessed, held, uncertain, uncertain_ticket";

const entryOf = (row: EntryRow): DraftEntry => ({
  id: row.id,
  date: row.date as VnDate,
  position: row.position,
  logTicket: row.log_ticket,
  workRef: row.work_ref,
  durationMinutes: row.duration_minutes,
  description: row.description,
  ticketSource: row.ticket_source as TicketSource | null, // CHECK của bảng giữ miền giá trị
  aiOrigin: aiOriginOf(row.ai_origin),
  dateGuessed: row.date_guessed === 1,
  held: row.held === 1,
  uncertain: row.uncertain === 1,
  ...(row.uncertain_ticket === null ? {} : { uncertainTicket: row.uncertain_ticket }),
});

/** Bảng `worklog_draft_day`, `worklog_draft_entry` (migration 0025, 095 D-9; 0057, 202; 0058, 205; 0059, 206). */
export class SqliteDraftRepository implements DraftRepository {
  constructor(private readonly db: Database) {}

  versionsOf(ownerUserId: number, dates: readonly VnDate[]): Map<VnDate, number> {
    const out = new Map<VnDate, number>();
    const stmt = this.db.raw.prepare("SELECT version FROM worklog_draft_day WHERE owner_user_id = ? AND date = ?");
    for (const date of dates) {
      const row = stmt.get(ownerUserId, date) as { version: number } | undefined;
      out.set(date, row?.version ?? 0);
    }
    return out;
  }

  entriesBetween(ownerUserId: number, from: VnDate, to: VnDate): DraftEntry[] {
    const rows = this.db.raw
      .prepare(`SELECT ${ENTRY_COLUMNS} FROM worklog_draft_entry WHERE owner_user_id = ? AND date BETWEEN ? AND ? ORDER BY date, position, id`)
      .all(ownerUserId, from, to) as unknown as EntryRow[];
    return rows.map(entryOf);
  }

  entriesOfDates(ownerUserId: number, dates: readonly VnDate[]): DraftEntry[] {
    const stmt = this.db.raw.prepare(`SELECT ${ENTRY_COLUMNS} FROM worklog_draft_entry WHERE owner_user_id = ? AND date = ? ORDER BY position, id`);
    return [...new Set(dates)].sort().flatMap((date) => (stmt.all(ownerUserId, date) as unknown as EntryRow[]).map(entryOf));
  }

  entryOf(ownerUserId: number, entryId: number): DraftEntry | null {
    const row = this.db.raw.prepare(`SELECT ${ENTRY_COLUMNS} FROM worklog_draft_entry WHERE owner_user_id = ? AND id = ?`).get(ownerUserId, entryId) as unknown as EntryRow | undefined;
    return row === undefined ? null : entryOf(row);
  }

  writeDays(ownerUserId: number, days: readonly DraftDayWrite[], at: string): number[][] {
    const update = this.db.raw.prepare(
      "UPDATE worklog_draft_entry SET date = ?, position = ?, log_ticket = ?, work_ref = ?, duration_minutes = ?, description = ?, ticket_source = ?, ai_origin = ?, date_guessed = ?, held = ?, uncertain = ?, uncertain_ticket = CASE WHEN ? = 1 THEN COALESCE(?, uncertain_ticket) END, updated_at = ? WHERE id = ? AND owner_user_id = ?",
    );
    const insert = this.db.raw.prepare(
      "INSERT INTO worklog_draft_entry (owner_user_id, date, position, log_ticket, work_ref, duration_minutes, description, ticket_source, ai_origin, date_guessed, held, uncertain, uncertain_ticket, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    // Bước 1: sửa/thêm mọi dòng của mọi ngày trước (dòng đổi ngày đã mang ngày mới), rồi mới xoá phần còn lại của từng ngày.
    const ids = days.map((day) =>
      day.entries.map((e) => {
        const values = [day.date, e.position, e.logTicket, e.workRef, e.durationMinutes, e.description, e.ticketSource, aiOriginJson(e.aiOrigin), e.dateGuessed ? 1 : 0, e.held ? 1 : 0, e.uncertain ? 1 : 0] as const;
        if (e.id !== null) {
          const changes = Number(update.run(...values, e.uncertain ? 1 : 0, e.uncertainTicket ?? null, at, e.id, ownerUserId).changes);
          if (changes !== 1) throw new Error("dòng nháp không thuộc người này"); // bên gọi đã kiểm; lỗi lập trình → rollback
          return e.id;
        }
        const sent = !e.uncertain ? null : e.uncertainTicket === undefined ? e.logTicket : e.uncertainTicket;
        return Number(insert.run(ownerUserId, ...values, sent, at, at).lastInsertRowid);
      }),
    );
    const upsertVersion = this.db.raw.prepare(
      "INSERT INTO worklog_draft_day (owner_user_id, date, version, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (owner_user_id, date) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at",
    );
    days.forEach((day, i) => {
      const kept = ids[i]!;
      const placeholders = kept.map(() => "?").join(", ");
      this.db.raw
        .prepare(`DELETE FROM worklog_draft_entry WHERE owner_user_id = ? AND date = ?${kept.length > 0 ? ` AND id NOT IN (${placeholders})` : ""}`)
        .run(ownerUserId, day.date, ...kept);
      upsertVersion.run(ownerUserId, day.date, day.version, at);
    });
    return ids;
  }

  setHeld(ownerUserId: number, entryIds: readonly number[], held: boolean): void {
    const stmt = this.db.raw.prepare("UPDATE worklog_draft_entry SET held = ? WHERE id = ? AND owner_user_id = ?");
    for (const id of entryIds) stmt.run(held ? 1 : 0, id, ownerUserId);
  }

  setUncertain(ownerUserId: number, entryIds: readonly number[], uncertain: boolean, sentTicket?: string | null): void {
    // Không truyền ticket thì ticket đang có trên dòng là ticket đã gửi.
    const stmt = this.db.raw.prepare(`UPDATE worklog_draft_entry SET uncertain = ?, uncertain_ticket = ${!uncertain ? "NULL" : sentTicket === undefined ? "log_ticket" : "?"} WHERE id = ? AND owner_user_id = ?`);
    for (const id of entryIds) stmt.run(uncertain ? 1 : 0, ...(uncertain && sentTicket !== undefined ? [sentTicket] : []), id, ownerUserId);
  }

  setVersion(ownerUserId: number, date: VnDate, version: number, at: string): void {
    this.db.raw.prepare("UPDATE worklog_draft_day SET version = ?, updated_at = ? WHERE owner_user_id = ? AND date = ?").run(version, at, ownerUserId, date);
  }

  countOf(ownerUserId: number, date: VnDate): number {
    return (this.db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_draft_entry WHERE owner_user_id = ? AND date = ?").get(ownerUserId, date) as { n: number }).n;
  }

  savedAtOf(ownerUserId: number, date: VnDate): string | null {
    const row = this.db.raw.prepare("SELECT updated_at FROM worklog_draft_day WHERE owner_user_id = ? AND date = ?").get(ownerUserId, date) as { updated_at: string } | undefined;
    return row?.updated_at ?? null;
  }

  deleteEntry(ownerUserId: number, entryId: number, version: number, at: string): boolean {
    const row = this.db.raw.prepare("SELECT date FROM worklog_draft_entry WHERE id = ? AND owner_user_id = ?").get(entryId, ownerUserId) as { date: string } | undefined;
    if (row === undefined) return false;
    this.db.raw.prepare("DELETE FROM worklog_draft_entry WHERE id = ? AND owner_user_id = ?").run(entryId, ownerUserId);
    this.db.raw
      .prepare(
        "INSERT INTO worklog_draft_day (owner_user_id, date, version, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (owner_user_id, date) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at",
      )
      .run(ownerUserId, row.date, version, at);
    return true;
  }
}
