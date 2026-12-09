import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { SessionRepository } from "../application/session-repository.port.ts";
import type { Session, UserId } from "../domain/session.ts";

interface Row {
  token_hash: string;
  user_id: number;
  created_at: string;
  expires_at: string;
}

export class SqliteSessionRepository implements SessionRepository {
  constructor(private readonly db: Database) {}

  add(session: Session): void {
    this.db.raw
      .prepare("INSERT INTO user_session (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(session.tokenHash, session.userId, session.createdAt, session.expiresAt);
  }

  findByTokenHash(tokenHash: string): Session | null {
    const row = this.db.raw.prepare("SELECT * FROM user_session WHERE token_hash = ?").get(tokenHash) as Row | undefined;
    return row ? { tokenHash: row.token_hash, userId: row.user_id, createdAt: row.created_at, expiresAt: row.expires_at } : null;
  }

  deleteByTokenHash(tokenHash: string): void {
    this.db.raw.prepare("DELETE FROM user_session WHERE token_hash = ?").run(tokenHash);
  }

  deleteAllOfUser(userId: UserId): number {
    return Number(this.db.raw.prepare("DELETE FROM user_session WHERE user_id = ?").run(userId).changes);
  }

  countActiveByUser(now: string): Map<UserId, number> {
    const rows = this.db.raw.prepare("SELECT user_id, count(*) AS n FROM user_session WHERE expires_at > ? GROUP BY user_id").all(now) as Array<{ user_id: number; n: number }>;
    return new Map(rows.map((r) => [r.user_id, r.n]));
  }

  deleteExpired(now: string): number {
    return Number(this.db.raw.prepare("DELETE FROM user_session WHERE expires_at <= ?").run(now).changes);
  }
}
