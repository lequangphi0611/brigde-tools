import { z } from "zod";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { EditExampleRepository } from "../application/edit-example-repository.port.ts";
import { MAX_EDIT_EXAMPLES, type EditExample, type EditExampleContent } from "../domain/edit-example.ts";
import type { VnDate } from "../domain/vn-date.ts";

/** Hình dạng cột JSON (099 D-4): chỉ kiểm cấu trúc, sai → `StorageError("corrupt")`. */
const valueShape = {
  logTicket: z.string().nullable(),
  workRef: z.string().nullable(),
  durationMinutes: z.number().nullable(),
  description: z.string(),
};
const aiEntrySchema = z.object(valueShape).strict();
const loggedSchema = z.object({ date: z.string(), ...valueShape }).strict();

type Row = {
  id: number;
  owner_user_id: number;
  rule_set_id: number;
  rule_version: number;
  user_text: string;
  ai_entry: string;
  logged_entry: string;
  created_at: string;
};

function jsonOf<T>(raw: string, schema: z.ZodType<T>, column: string): T {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new StorageError("corrupt", `${column} không phải JSON`);
  }
  const shaped = schema.safeParse(json);
  if (!shaped.success) throw new StorageError("corrupt", `${column} sai cấu trúc`);
  return shaped.data;
}

function exampleOf(row: Row): EditExample {
  const ai = jsonOf(row.ai_entry, aiEntrySchema, "worklog_edit_example.ai_entry");
  const logged = jsonOf(row.logged_entry, loggedSchema, "worklog_edit_example.logged_entry");
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    ruleSetId: row.rule_set_id,
    ruleVersion: row.rule_version,
    userText: row.user_text,
    aiEntry: { logTicket: ai.logTicket, workRef: ai.workRef, durationMinutes: ai.durationMinutes, description: ai.description },
    logged: { date: logged.date as VnDate, logTicket: logged.logTicket, workRef: logged.workRef, durationMinutes: logged.durationMinutes, description: logged.description },
    createdAt: row.created_at,
  };
}

/** Bảng `worklog_edit_example` (migration 0028, 099 D-4). Chỉ composition root dựng. */
export class SqliteEditExampleRepository implements EditExampleRepository {
  constructor(private readonly db: Database) {}

  add(ownerUserId: number, e: EditExampleContent, loggedEntryId: number | null): number {
    const aiEntry = JSON.stringify({ logTicket: e.aiEntry.logTicket, workRef: e.aiEntry.workRef, durationMinutes: e.aiEntry.durationMinutes, description: e.aiEntry.description });
    const logged = JSON.stringify({
      date: e.logged.date,
      logTicket: e.logged.logTicket,
      workRef: e.logged.workRef,
      durationMinutes: e.logged.durationMinutes,
      description: e.logged.description,
    });
    const id = Number(
      this.db.raw
        .prepare(
          "INSERT INTO worklog_edit_example (owner_user_id, rule_set_id, rule_version, user_text, ai_entry, logged_entry, logged_entry_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(ownerUserId, e.ruleSetId, e.ruleVersion, e.userText, aiEntry, logged, loggedEntryId, e.createdAt).lastInsertRowid,
    );
    this.db.raw
      .prepare(
        "DELETE FROM worklog_edit_example WHERE owner_user_id = ? AND id NOT IN (SELECT id FROM worklog_edit_example WHERE owner_user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?)",
      )
      .run(ownerUserId, ownerUserId, MAX_EDIT_EXAMPLES);
    return id;
  }

  listForRuleSet(ownerUserId: number, ruleSetId: number): EditExample[] {
    return this.rowsOf(ownerUserId, ruleSetId).map(exampleOf);
  }

  listReadableForRuleSet(ownerUserId: number, ruleSetId: number): EditExample[] {
    const out: EditExample[] = [];
    for (const row of this.rowsOf(ownerUserId, ruleSetId)) {
      try {
        out.push(exampleOf(row));
      } catch (error) {
        if (!(error instanceof StorageError)) throw error;
      }
    }
    return out;
  }

  private rowsOf(ownerUserId: number, ruleSetId: number): Row[] {
    return this.db.raw
      .prepare("SELECT * FROM worklog_edit_example WHERE owner_user_id = ? AND rule_set_id = ? ORDER BY created_at DESC, id DESC")
      .all(ownerUserId, ruleSetId) as unknown as Row[];
  }

  delete(ownerUserId: number, id: number): boolean {
    return Number(this.db.raw.prepare("DELETE FROM worklog_edit_example WHERE owner_user_id = ? AND id = ?").run(ownerUserId, id).changes) > 0;
  }

  deleteOfLogged(ownerUserId: number, loggedEntryId: number): void {
    this.db.raw.prepare("DELETE FROM worklog_edit_example WHERE owner_user_id = ? AND logged_entry_id = ?").run(ownerUserId, loggedEntryId);
  }

  countOf(ownerUserId: number): number {
    return (this.db.raw.prepare("SELECT COUNT(*) AS n FROM worklog_edit_example WHERE owner_user_id = ?").get(ownerUserId) as { n: number }).n;
  }
}
