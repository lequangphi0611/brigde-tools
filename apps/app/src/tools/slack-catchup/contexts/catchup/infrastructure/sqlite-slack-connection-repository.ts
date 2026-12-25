import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { SlackConnectionRepository, StoredSlackConnection } from "../application/slack-connection-repository.port.ts";
import type { ConnectionRejection } from "../domain/slack-connection.ts";

interface Row {
  user_id: number;
  workspace_id: number;
  sealed_token: string;
  token_hint: string;
  team_id: string;
  slack_user_id: string;
  enterprise_id: string | null;
  rejected_reason: string | null;
  saved_at: string;
  checked_at: string;
}

const COLUMNS = "user_id, workspace_id, sealed_token, token_hint, team_id, slack_user_id, enterprise_id, rejected_reason, saved_at, checked_at";

const connectionOf = (r: Row): StoredSlackConnection => ({
  userId: r.user_id,
  workspaceId: r.workspace_id,
  sealedToken: r.sealed_token,
  tokenHint: r.token_hint,
  teamId: r.team_id,
  slackUserId: r.slack_user_id,
  enterpriseId: r.enterprise_id,
  rejectedReason: r.rejected_reason as ConnectionRejection | null,
  savedAt: r.saved_at,
  checkedAt: r.checked_at,
});

/** Bảng `catchup_connection` (migration 0049). Chỉ dạng niêm phong của token tới đây. */
export class SqliteSlackConnectionRepository implements SlackConnectionRepository {
  constructor(private readonly db: Database) {}

  of(userId: number, workspaceId: number): StoredSlackConnection | null {
    const row = this.db.raw.prepare(`SELECT ${COLUMNS} FROM catchup_connection WHERE user_id = ? AND workspace_id = ?`).get(userId, workspaceId) as Row | undefined;
    return row ? connectionOf(row) : null;
  }

  listOf(userId: number): readonly StoredSlackConnection[] {
    const rows = this.db.raw.prepare(`SELECT ${COLUMNS} FROM catchup_connection WHERE user_id = ? ORDER BY workspace_id`).all(userId) as unknown as Row[];
    return rows.map(connectionOf);
  }

  countForWorkspace(workspaceId: number): number {
    return (this.db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_connection WHERE workspace_id = ?").get(workspaceId) as { n: number }).n;
  }

  otherEnterpriseIds(userId: number, workspaceId: number): readonly string[] {
    const rows = this.db.raw
      .prepare("SELECT DISTINCT enterprise_id FROM catchup_connection WHERE enterprise_id IS NOT NULL AND NOT (user_id = ? AND workspace_id = ?) ORDER BY enterprise_id")
      .all(userId, workspaceId) as Array<{ enterprise_id: string }>;
    return rows.map((r) => r.enterprise_id);
  }

  save(c: StoredSlackConnection): void {
    this.db.raw
      .prepare(
        `INSERT INTO catchup_connection (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, workspace_id) DO UPDATE SET sealed_token = excluded.sealed_token, token_hint = excluded.token_hint,
           team_id = excluded.team_id, slack_user_id = excluded.slack_user_id, enterprise_id = excluded.enterprise_id,
           rejected_reason = excluded.rejected_reason, saved_at = excluded.saved_at, checked_at = excluded.checked_at`,
      )
      .run(c.userId, c.workspaceId, c.sealedToken, c.tokenHint, c.teamId, c.slackUserId, c.enterpriseId, c.rejectedReason, c.savedAt, c.checkedAt);
  }

  markRejected(userId: number, workspaceId: number, reason: ConnectionRejection, sealedToken: SealedSecret): boolean {
    const { changes } = this.db.raw
      .prepare("UPDATE catchup_connection SET rejected_reason = ? WHERE user_id = ? AND workspace_id = ? AND sealed_token = ? AND rejected_reason IS NOT ?")
      .run(reason, userId, workspaceId, sealedToken, reason);
    return Number(changes) > 0;
  }

  markChecked(userId: number, workspaceId: number, at: string, sealedToken: SealedSecret): boolean {
    const { changes } = this.db.raw
      .prepare("UPDATE catchup_connection SET rejected_reason = NULL, checked_at = ? WHERE user_id = ? AND workspace_id = ? AND sealed_token = ?")
      .run(at, userId, workspaceId, sealedToken);
    return Number(changes) > 0;
  }

  delete(userId: number, workspaceId: number): boolean {
    return Number(this.db.raw.prepare("DELETE FROM catchup_connection WHERE user_id = ? AND workspace_id = ?").run(userId, workspaceId).changes) > 0;
  }

  deleteForWorkspace(workspaceId: number): number {
    return Number(this.db.raw.prepare("DELETE FROM catchup_connection WHERE workspace_id = ?").run(workspaceId).changes);
  }
}
