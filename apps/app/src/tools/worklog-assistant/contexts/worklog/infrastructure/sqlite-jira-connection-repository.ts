import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { JiraConnectionRepository, StoredJiraLink, StoredJiraPat } from "../application/jira-connection-repository.port.ts";
import type { PatRejection } from "../domain/jira-connection.ts";

interface LinkRow {
  user_id: number;
  jira_key: string;
  jira_name: string;
  display_name: string | null;
  linked_at: string;
  refreshed_at: string;
}

interface PatRow {
  user_id: number;
  sealed_token: string;
  token_hint: string;
  jira_base_url: string;
  rejected_reason: string | null;
  created_at: string;
  updated_at: string;
}

const LINK_COLUMNS = "user_id, jira_key, jira_name, display_name, linked_at, refreshed_at";
const PAT_COLUMNS = "user_id, sealed_token, token_hint, jira_base_url, rejected_reason, created_at, updated_at";

const linkOfRow = (r: LinkRow): StoredJiraLink => ({
  userId: Number(r.user_id),
  jiraKey: r.jira_key,
  jiraName: r.jira_name,
  displayName: r.display_name,
  linkedAt: r.linked_at,
  refreshedAt: r.refreshed_at,
});

/** Bảng `worklog_jira_link`, `worklog_jira_pat` (migration 0020, 089 D-3). Chỉ dạng niêm phong của PAT tới đây. */
export class SqliteJiraConnectionRepository implements JiraConnectionRepository {
  constructor(private readonly db: Database) {}

  linkOf(userId: number): StoredJiraLink | null {
    const r = this.db.raw.prepare(`SELECT ${LINK_COLUMNS} FROM worklog_jira_link WHERE user_id = ?`).get(userId) as LinkRow | undefined;
    return r ? linkOfRow(r) : null;
  }

  linkOwnerOf(jiraKey: string): number | null {
    const r = this.db.raw.prepare("SELECT user_id FROM worklog_jira_link WHERE jira_key = ?").get(jiraKey) as { user_id: number } | undefined;
    return r ? Number(r.user_id) : null;
  }

  listLinks(): StoredJiraLink[] {
    return (this.db.raw.prepare(`SELECT ${LINK_COLUMNS} FROM worklog_jira_link ORDER BY linked_at, user_id`).all() as unknown as LinkRow[]).map(linkOfRow);
  }

  insertLink(l: StoredJiraLink): boolean {
    // ON CONFLICT DO NOTHING (không đích) bỏ qua cả hai ràng buộc duy nhất: user_id (PK) và jira_key.
    const res = this.db.raw
      .prepare(`INSERT INTO worklog_jira_link (${LINK_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .run(l.userId, l.jiraKey, l.jiraName, l.displayName, l.linkedAt, l.refreshedAt);
    return Number(res.changes) > 0;
  }

  refreshLink(userId: number, jiraName: string, displayName: string | null, at: string): void {
    this.db.raw.prepare("UPDATE worklog_jira_link SET jira_name = ?, display_name = ?, refreshed_at = ? WHERE user_id = ?").run(jiraName, displayName, at, userId);
  }

  deleteLink(userId: number): boolean {
    return Number(this.db.raw.prepare("DELETE FROM worklog_jira_link WHERE user_id = ?").run(userId).changes) > 0;
  }

  patOf(userId: number): StoredJiraPat | null {
    const r = this.db.raw.prepare(`SELECT ${PAT_COLUMNS} FROM worklog_jira_pat WHERE user_id = ?`).get(userId) as PatRow | undefined;
    if (!r) return null;
    return {
      userId: Number(r.user_id),
      sealedToken: r.sealed_token,
      tokenHint: r.token_hint,
      jiraBaseUrl: r.jira_base_url,
      rejectedReason: r.rejected_reason as PatRejection | null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  savePat(p: StoredJiraPat): void {
    this.db.raw
      .prepare(
        `INSERT INTO worklog_jira_pat (${PAT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET sealed_token = excluded.sealed_token, token_hint = excluded.token_hint,
           jira_base_url = excluded.jira_base_url, rejected_reason = excluded.rejected_reason, updated_at = excluded.updated_at`,
      )
      .run(p.userId, p.sealedToken, p.tokenHint, p.jiraBaseUrl, p.rejectedReason, p.createdAt, p.updatedAt);
  }

  markPatRejected(userId: number, reason: PatRejection, sealedToken: string): boolean {
    const res = this.db.raw
      .prepare("UPDATE worklog_jira_pat SET rejected_reason = ? WHERE user_id = ? AND sealed_token = ? AND rejected_reason IS NULL")
      .run(reason, userId, sealedToken);
    return Number(res.changes) > 0;
  }

  deletePat(userId: number): boolean {
    return Number(this.db.raw.prepare("DELETE FROM worklog_jira_pat WHERE user_id = ?").run(userId).changes) > 0;
  }
}
