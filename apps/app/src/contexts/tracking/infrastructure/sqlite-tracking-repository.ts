import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import type { TrackingRepository } from "../application/tracking-repository.port.ts";
import type { Content, ContentKind } from "../domain/content.ts";
import type { StoredIssue, TrackedProject } from "../domain/issue.ts";
import { markRead, unreadAt, type IssueReadState } from "../domain/read-state.ts";

interface ProjectRow {
  id: string;
  owner: string;
  owner_type: "org" | "user";
  number: number;
  baselined_at: string | null;
  last_polled_at: string | null;
  title: string | null;
}

interface IssueRow {
  id: string;
  project_id: string;
  gh_updated_at: string;
  closed: number;
  contents_loaded: number;
  repo: string | null;
  number: number | null;
  url: string | null;
  assignees: string | null;
  listening?: number | null;
}

interface ReadStateRow {
  id: string;
  unread_since: string | null;
  last_translated_at: string | null;
}

const toReadState = (r: ReadStateRow): IssueReadState => ({ unreadSince: r.unread_since, lastTranslatedAt: r.last_translated_at });

interface ContentRow {
  id: string;
  issue_id: string;
  kind: ContentKind;
  gh_id: string | null;
  author: string | null;
  text: string;
  hash: string;
  gh_created_at: string | null;
  gh_updated_at: string;
}

const toProject = (r: ProjectRow): TrackedProject => ({
  id: r.id,
  owner: r.owner,
  ownerType: r.owner_type,
  number: r.number,
  baselinedAt: r.baselined_at,
  lastPolledAt: r.last_polled_at,
  title: r.title,
});

const toIssue = (r: IssueRow): StoredIssue => ({
  id: r.id,
  projectId: r.project_id,
  ghUpdatedAt: r.gh_updated_at,
  closed: r.closed === 1,
  contentsLoaded: r.contents_loaded === 1,
  repo: r.repo,
  number: r.number,
  url: r.url,
  assignees: r.assignees === null ? null : (JSON.parse(r.assignees) as string[]),
  ...(r.listening === 0 || r.listening === 1 ? { listening: r.listening === 1 } : {}),
});

const toContent = (r: ContentRow): Content & { issueId: string } => ({
  id: r.id,
  issueId: r.issue_id,
  kind: r.kind,
  ghId: r.gh_id,
  author: r.author,
  text: r.text,
  hash: r.hash,
  ghCreatedAt: r.gh_created_at,
  ghUpdatedAt: r.gh_updated_at,
});

/** `TrackingRepository` trên SQLite (bảng `tracked_project`, `issue`, `content`; migration 0003). Thời gian ghi do caller (từ `Clock`) đưa vào. */
export class SqliteTrackingRepository implements TrackingRepository {
  constructor(private readonly db: Database) {}

  ensureProject(ref: { id: string; owner: string; ownerType: "org" | "user"; number: number }): TrackedProject {
    this.db.raw
      .prepare("INSERT INTO tracked_project (id, owner, owner_type, number) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")
      .run(ref.id, ref.owner, ref.ownerType, ref.number);
    const project = this.getProject(ref.id);
    if (!project) throw new Error("tracked_project không tồn tại sau khi chèn");
    return project;
  }

  getProject(id: string): TrackedProject | undefined {
    const row = this.db.raw.prepare("SELECT * FROM tracked_project WHERE id = ?").get(id) as ProjectRow | undefined;
    return row && toProject(row);
  }

  markBaselined(projectId: string, at: string): void {
    this.db.raw.prepare("UPDATE tracked_project SET baselined_at = ? WHERE id = ?").run(at, projectId);
  }

  markPolled(projectId: string, at: string): void {
    this.db.raw.prepare("UPDATE tracked_project SET last_polled_at = ? WHERE id = ?").run(at, projectId);
  }

  setProjectTitle(projectId: string, title: string): void {
    this.db.raw.prepare("UPDATE tracked_project SET title = ? WHERE id = ?").run(title, projectId);
  }

  listIssues(projectId: string): StoredIssue[] {
    const rows = this.db.raw.prepare("SELECT * FROM issue WHERE project_id = ? ORDER BY id").all(projectId) as unknown as IssueRow[];
    return rows.map(toIssue);
  }

  getIssue(id: string): StoredIssue | undefined {
    const row = this.db.raw.prepare("SELECT * FROM issue WHERE id = ?").get(id) as IssueRow | undefined;
    return row && toIssue(row);
  }

  listRecentIssues(limit: number): StoredIssue[] {
    const rows = this.db.raw.prepare("SELECT * FROM issue WHERE contents_loaded = 1 ORDER BY id").all() as unknown as IssueRow[];
    return rows
      .map(toIssue)
      .sort((a, b) => Date.parse(b.ghUpdatedAt) - Date.parse(a.ghUpdatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, Math.max(0, limit));
  }

  setListening(issueId: string, listening: boolean | null): void {
    this.db.raw.prepare("UPDATE issue SET listening = ? WHERE id = ?").run(listening === null ? null : listening ? 1 : 0, issueId);
  }

  saveIssue(issue: StoredIssue): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, repo, number, url, assignees)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET project_id = excluded.project_id, gh_updated_at = excluded.gh_updated_at,
           closed = excluded.closed, contents_loaded = excluded.contents_loaded, repo = excluded.repo,
           number = excluded.number, url = excluded.url, assignees = excluded.assignees`,
      )
      .run(
        issue.id,
        issue.projectId,
        issue.ghUpdatedAt,
        issue.closed ? 1 : 0,
        issue.contentsLoaded ? 1 : 0,
        issue.repo,
        issue.number,
        issue.url,
        issue.assignees === null ? null : JSON.stringify(issue.assignees),
      );
  }

  listContents(issueId: string): Array<Content & { issueId: string }> {
    const rows = this.db.raw.prepare("SELECT * FROM content WHERE issue_id = ? ORDER BY rowid").all(issueId) as unknown as ContentRow[];
    return rows.map(toContent);
  }

  listTitles(issueIds: readonly string[]): Array<Content & { issueId: string }> {
    if (issueIds.length === 0) return [];
    const marks = issueIds.map(() => "?").join(", ");
    const rows = this.db.raw
      .prepare(`SELECT * FROM content WHERE kind = 'title' AND issue_id IN (${marks}) ORDER BY rowid`)
      .all(...issueIds) as unknown as ContentRow[];
    return rows.map(toContent);
  }

  upsertContents(issueId: string, contents: readonly Content[]): void {
    const stmt = this.db.raw.prepare(
      `INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET issue_id = excluded.issue_id, kind = excluded.kind, gh_id = excluded.gh_id,
         author = excluded.author, text = excluded.text, hash = excluded.hash,
         gh_created_at = excluded.gh_created_at, gh_updated_at = excluded.gh_updated_at`,
    );
    for (const c of contents) stmt.run(c.id, issueId, c.kind, c.ghId, c.author, c.text, c.hash, c.ghCreatedAt, c.ghUpdatedAt);
  }

  lastSeen(projectId: string): string | null {
    const rows = this.db.raw.prepare("SELECT gh_updated_at FROM issue WHERE project_id = ?").all(projectId) as Array<{ gh_updated_at: string }>;
    let best: string | null = null;
    for (const { gh_updated_at } of rows) {
      if (best === null || Date.parse(gh_updated_at) > Date.parse(best)) best = gh_updated_at;
    }
    return best;
  }

  getReadState(issueId: string): IssueReadState | undefined {
    const row = this.db.raw.prepare("SELECT id, unread_since, last_translated_at FROM issue WHERE id = ?").get(issueId) as ReadStateRow | undefined;
    return row && toReadState(row);
  }

  listReadStates(issueIds: readonly string[]): Map<string, IssueReadState> {
    if (issueIds.length === 0) return new Map();
    const marks = issueIds.map(() => "?").join(", ");
    const rows = this.db.raw
      .prepare(`SELECT id, unread_since, last_translated_at FROM issue WHERE id IN (${marks})`)
      .all(...issueIds) as unknown as ReadStateRow[];
    return new Map(rows.map((r) => [r.id, toReadState(r)] as const));
  }

  updateReadState(issueId: string, state: IssueReadState): void {
    this.db.raw
      .prepare("UPDATE issue SET unread_since = ?, last_translated_at = ? WHERE id = ?")
      .run(state.unreadSince, state.lastTranslatedAt, issueId);
  }

  listUnread(limit: number): Array<{ issue: StoredIssue; readState: IssueReadState }> {
    const rows = this.db.raw.prepare("SELECT * FROM issue WHERE unread_since IS NOT NULL ORDER BY id").all() as unknown as Array<IssueRow & ReadStateRow>;
    const at = (s: IssueReadState): number => Date.parse(unreadAt(s) ?? "") || 0;
    return rows
      .map((r) => ({ issue: toIssue(r), readState: toReadState(r) }))
      .sort((a, b) => at(b.readState) - at(a.readState) || (a.issue.id < b.issue.id ? -1 : a.issue.id > b.issue.id ? 1 : 0))
      .slice(0, Math.max(0, limit));
  }

  countUnread(): number {
    const row = this.db.raw.prepare("SELECT COUNT(*) AS n FROM issue WHERE unread_since IS NOT NULL").get() as { n: number };
    return row.n;
  }

  markAllRead(upTo: string): number {
    const rows = this.db.raw
      .prepare("SELECT id, unread_since, last_translated_at FROM issue WHERE unread_since IS NOT NULL")
      .all() as unknown as ReadStateRow[];
    let marked = 0;
    for (const r of rows) {
      const result = markRead(toReadState(r), upTo);
      if (!result.changed) continue;
      this.updateReadState(r.id, result.state);
      marked++;
    }
    return marked;
  }
}
