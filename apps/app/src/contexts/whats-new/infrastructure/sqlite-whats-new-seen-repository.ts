import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { WhatsNewSeenRepository } from "../application/whats-new-seen-repository.port.ts";

/**
 * Bảng `whats_new_seen` (migration 0040, 125 D-5). Nơi duy nhất ngoài migration nhắc tới bảng này. Idempotent bằng `ON CONFLICT DO NOTHING`
 * (không `INSERT OR IGNORE`: cách đó nuốt cả lỗi CHECK như `user_id ≤ 0`).
 */
export class SqliteWhatsNewSeenRepository implements WhatsNewSeenRepository {
  constructor(private readonly db: Database) {}

  seenBatchIds(userId: number): ReadonlySet<string> {
    const rows = this.db.raw.prepare("SELECT batch_id FROM whats_new_seen WHERE user_id = ?").all(userId) as unknown as Array<{ batch_id: string }>;
    return new Set(rows.map((r) => r.batch_id));
  }

  markSeen(userId: number, batchIds: readonly string[]): void {
    const insert = this.db.raw.prepare("INSERT INTO whats_new_seen (user_id, batch_id) VALUES (?, ?) ON CONFLICT (user_id, batch_id) DO NOTHING");
    for (const batchId of new Set(batchIds)) insert.run(userId, batchId);
  }
}
