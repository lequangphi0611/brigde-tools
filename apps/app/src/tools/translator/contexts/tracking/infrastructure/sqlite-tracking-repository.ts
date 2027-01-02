import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import type { TrackingRepository } from "../application/tracking-repository.port.ts";
import { SCANNING, type BoardScan, type BoardScanState } from "../domain/board-scan.ts";
import type { AssigneeSet } from "../domain/assignee-change.ts";
import type { CloseRule } from "../domain/close-rule.ts";
import { mentionsOf, type Content, type ContentKind } from "../domain/content.ts";
import type { IssueRelations, RelatedIssueRef } from "../domain/issue-relations.ts";
import type { AddedBy, IssueBoard, IssueCard, LabelSet, OnBoardIssue, ProjectIssue, ProjectSource, StoredIssue, TrackedProject } from "../domain/issue.ts";
import type { SavedBacklogFilter } from "../domain/saved-backlog-filter.ts";
import type { PollRecordStatus, ProjectPollRecord } from "../domain/poll-record.ts";
import { isUnread, NO_READ_MARK, readStateFor, unreadAt, type IssueReadState, type ReadMark } from "../domain/read-state.ts";
import type { ManualInterest, RelevanceContent } from "../domain/relevance.ts";

/** 054a: hàng `issue_relation`. */
interface RelationRow {
  issue_id: string;
  parent_node_id: string | null;
  parent_repo: string | null;
  parent_number: number | null;
  parent_url: string | null;
  parent_title: string | null;
  parent_state: "OPEN" | "CLOSED" | null;
  sub_issue_total: number;
}

/** 054a: hàng `issue_sub_issue` (mọi cột con NULL = không đọc được). */
interface SubIssueRow {
  parent_id: string;
  position: number;
  child_node_id: string | null;
  repo: string | null;
  number: number | null;
  url: string | null;
  title: string | null;
  state: "OPEN" | "CLOSED" | null;
}

interface ProjectRow {
  id: string;
  owner: string;
  owner_type: "org" | "user";
  number: number;
  baselined_at: string | null;
  last_polled_at: string | null;
  title: string | null;
  status_field: string;
  closed_statuses: string;
  source: ProjectSource;
  seq: number;
  removed_at: string | null;
  last_poll_finished_at: string | null;
  last_poll_status: PollRecordStatus | null;
  last_poll_reason: string | null;
  added_by_user_id: number | null;
  added_at: string | null;
  restricted: number;
  scan_state: BoardScanState;
  scan_paused_at: string | null;
  scan_paused_by_user_id: number | null;
  scan_resumed_at: string | null;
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
  closed_since: string | null;
  contents_cleaned_at: string | null;
  contents_fetched_at: string | null;
}

interface IssueCardRow {
  issue_id: string;
  repo: string;
  number: number;
  url: string;
  title: string;
  gh_updated_at: string;
}

const toCard = (r: IssueCardRow): IssueCard => ({ issueId: r.issue_id, repo: r.repo, number: r.number, url: r.url, title: r.title, ghUpdatedAt: r.gh_updated_at });

/** 230: điều kiện SQL của `hasCleanedContents` (giờ ISO UTC từ `Clock` nên so chuỗi được). */
const CLEANED_SQL = "contents_cleaned_at IS NOT NULL AND COALESCE(contents_fetched_at, '') < contents_cleaned_at";

/** Hàng `issue` ghép dấu đọc của một người xem (103); cột dấu đặt tên riêng để không trùng `issue.unread_since` (không dùng nữa). */
interface ReadStateRow {
  id: string;
  last_translated_at: string | null;
  mark_read_up_to: string | null;
  mark_unread_since: string | null;
  mark_assigned_at: string | null;
}

type MarkColumns = Pick<ReadStateRow, "mark_read_up_to" | "mark_unread_since" | "mark_assigned_at">;
const markOf = (r: MarkColumns): ReadMark => ({ readUpTo: r.mark_read_up_to, unreadSince: r.mark_unread_since, assignedAt: r.mark_assigned_at });

/** Cột read state theo người xem: `issue i` LEFT JOIN `issue_read_mark m` của người xem (tham số đầu tiên). */
const READ_STATE_JOIN = "LEFT JOIN issue_read_mark m ON m.issue_id = i.id AND m.viewer_id = ?";
const MARK_COLUMNS = "m.read_up_to AS mark_read_up_to, m.unread_since AS mark_unread_since, m.assigned_at AS mark_assigned_at";
const READ_STATE_COLUMNS = `i.id AS id, i.last_translated_at AS last_translated_at, ${MARK_COLUMNS}`;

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
  mentions: string | null;
}

/** Chỉ mục mention đã lưu (JSON) hoặc `null` khi chưa lập. */
const parseMentions = (raw: string | null): readonly string[] | null => (raw === null ? null : (JSON.parse(raw) as string[]));

/** Cắt danh sách id để không vượt giới hạn tham số SQLite. */
function* chunks<T>(items: readonly T[], size = 500): Generator<readonly T[]> {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}

const toProject = (r: ProjectRow): TrackedProject => ({
  id: r.id,
  owner: r.owner,
  ownerType: r.owner_type,
  number: r.number,
  baselinedAt: r.baselined_at,
  lastPolledAt: r.last_polled_at,
  title: r.title,
  statusField: r.status_field,
  closedStatuses: JSON.parse(r.closed_statuses) as string[],
  seq: r.seq,
  source: r.source,
  removedAt: r.removed_at,
  lastPoll:
    r.last_poll_finished_at !== null && r.last_poll_status !== null
      ? { finishedAt: r.last_poll_finished_at, status: r.last_poll_status, ...(r.last_poll_reason !== null ? { reason: r.last_poll_reason } : {}) }
      : null,
  addedBy: r.added_by_user_id !== null && r.added_at !== null ? { userId: r.added_by_user_id, at: r.added_at } : null,
  restricted: r.restricted === 1,
  scan: { state: r.scan_state, pausedAt: r.scan_paused_at, pausedBy: r.scan_paused_by_user_id, resumedAt: r.scan_resumed_at },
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
  ...(r.closed_since !== null ? { closedSince: r.closed_since } : {}),
  ...(r.contents_cleaned_at !== null ? { contentsCleanedAt: r.contents_cleaned_at } : {}),
  ...(r.contents_fetched_at !== null ? { contentsFetchedAt: r.contents_fetched_at } : {}),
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
  // Chưa lập chỉ mục (nội dung trước 105, trước khi chạy bù) → tính từ text đã có.
  mentions: parseMentions(r.mentions) ?? mentionsOf(r.kind, r.text),
});

/** `TrackingRepository` trên SQLite (bảng `tracked_project`, `issue`, `content`; migration 0003). Thời gian ghi do caller (từ `Clock`) đưa vào. */
export class SqliteTrackingRepository implements TrackingRepository {
  constructor(private readonly db: Database) {}

  ensureProject(ref: { id: string; owner: string; ownerType: "org" | "user"; number: number }): TrackedProject {
    this.db.raw
      .prepare(
        "INSERT INTO tracked_project (id, owner, owner_type, number, seq) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM tracked_project)) ON CONFLICT (id) DO NOTHING",
      )
      .run(ref.id, ref.owner, ref.ownerType, ref.number);
    const project = this.getProject(ref.id);
    if (!project) throw new Error("tracked_project không tồn tại sau khi chèn");
    return project;
  }

  getProject(id: string): TrackedProject | undefined {
    const row = this.db.raw.prepare("SELECT * FROM tracked_project WHERE id = ?").get(id) as ProjectRow | undefined;
    return row && toProject(row);
  }

  listProjects(): TrackedProject[] {
    const rows = this.db.raw.prepare("SELECT * FROM tracked_project WHERE removed_at IS NULL ORDER BY seq").all() as unknown as ProjectRow[];
    return rows.map(toProject);
  }

  listAllProjects(): TrackedProject[] {
    const rows = this.db.raw.prepare("SELECT * FROM tracked_project ORDER BY seq").all() as unknown as ProjectRow[];
    return rows.map(toProject);
  }

  insertProject(p: Parameters<TrackingRepository["insertProject"]>[0]): TrackedProject {
    this.db.raw
      .prepare(
        `INSERT INTO tracked_project (id, owner, owner_type, number, status_field, closed_statuses, source, added_by_user_id, added_at, restricted, seq)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM tracked_project))`,
      )
      .run(p.id, p.owner, p.ownerType, p.number, p.statusField, JSON.stringify(p.closedStatuses), p.source, p.addedBy?.userId ?? null, p.addedBy?.at ?? null, p.restricted ? 1 : 0);
    const project = this.getProject(p.id);
    if (!project) throw new Error("tracked_project không tồn tại sau khi chèn");
    return project;
  }

  updateProjectConfig(id: string, c: { statusField: string; closedStatuses: readonly string[]; source: ProjectSource }): void {
    this.db.raw
      .prepare("UPDATE tracked_project SET status_field = ?, closed_statuses = ?, source = ? WHERE id = ?")
      .run(c.statusField, JSON.stringify(c.closedStatuses), c.source, id);
  }

  setCloseRule(id: string, rule: CloseRule): void {
    this.db.raw.prepare("UPDATE tracked_project SET status_field = ?, closed_statuses = ? WHERE id = ?").run(rule.statusField, JSON.stringify(rule.closedStatuses), id);
  }

  reactivateProject(id: string, c: Parameters<TrackingRepository["reactivateProject"]>[1]): void {
    this.db.raw
      .prepare("UPDATE tracked_project SET status_field = ?, closed_statuses = ?, source = ?, removed_at = NULL, baselined_at = NULL WHERE id = ?")
      .run(c.statusField, JSON.stringify(c.closedStatuses), c.source, id);
    if (c.addedBy) this.db.raw.prepare("UPDATE tracked_project SET added_by_user_id = ?, added_at = ? WHERE id = ?").run(c.addedBy.userId, c.addedBy.at, id);
    if (c.restricted !== undefined) this.setProjectRestricted(id, c.restricted);
  }

  setProjectRestricted(id: string, restricted: boolean): void {
    this.db.raw.prepare("UPDATE tracked_project SET restricted = ? WHERE id = ?").run(restricted ? 1 : 0, id);
  }

  saveBoardScan(id: string, scan: BoardScan): void {
    this.db.raw
      .prepare("UPDATE tracked_project SET scan_state = ?, scan_paused_at = ?, scan_paused_by_user_id = ?, scan_resumed_at = ? WHERE id = ?")
      .run(scan.state, scan.pausedAt, scan.pausedBy, scan.resumedAt, id);
  }

  recordSelfGrant(projectId: string, userId: number, at: string): void {
    this.db.raw.prepare("INSERT INTO project_self_grant (project_id, user_id, granted_at) VALUES (?, ?, ?)").run(projectId, userId, at);
  }

  listSelfGrants(projectIds: readonly string[]): Map<string, Array<{ readonly userId: number; readonly at: string }>> {
    const out = new Map<string, Array<{ readonly userId: number; readonly at: string }>>();
    for (const chunk of chunks(projectIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT project_id, user_id, granted_at FROM project_self_grant WHERE project_id IN (${marks}) ORDER BY granted_at, id`)
        .all(...chunk) as Array<{ project_id: string; user_id: number; granted_at: string }>;
      for (const r of rows) {
        const list = out.get(r.project_id) ?? [];
        list.push({ userId: r.user_id, at: r.granted_at });
        out.set(r.project_id, list);
      }
    }
    return out;
  }

  deleteSelfGrantsOf(projectId: string): void {
    this.db.raw.prepare("DELETE FROM project_self_grant WHERE project_id = ?").run(projectId);
  }

  getViewingProject(viewer: ViewerId): string | null {
    const row = this.db.raw.prepare("SELECT project_id FROM viewing_project WHERE viewer_id = ?").get(viewer) as { project_id: string } | undefined;
    return row?.project_id ?? null;
  }

  saveViewingProject(viewer: ViewerId, projectId: string, selectedAt: string): void {
    this.db.raw
      .prepare("INSERT INTO viewing_project (viewer_id, project_id, selected_at) VALUES (?, ?, ?) ON CONFLICT (viewer_id) DO UPDATE SET project_id = excluded.project_id, selected_at = excluded.selected_at")
      .run(viewer, projectId, selectedAt);
  }

  adoptViewingProject(from: ViewerId, to: ViewerId): boolean {
    const result = this.db.raw
      .prepare("UPDATE viewing_project SET viewer_id = ? WHERE viewer_id = ? AND NOT EXISTS (SELECT 1 FROM viewing_project WHERE viewer_id = ?)")
      .run(to, from, to);
    return Number(result.changes) > 0;
  }

  getClaimableStatuses(viewer: ViewerId, projectId: string): string[] {
    const row = this.db.raw.prepare("SELECT statuses FROM claimable_status WHERE viewer_id = ? AND project_id = ?").get(viewer, projectId) as { statuses: string } | undefined;
    return row ? (JSON.parse(row.statuses) as string[]) : [];
  }

  saveClaimableStatuses(viewer: ViewerId, projectId: string, statuses: readonly string[], at: string): void {
    if (statuses.length === 0) {
      this.db.raw.prepare("DELETE FROM claimable_status WHERE viewer_id = ? AND project_id = ?").run(viewer, projectId);
      return;
    }
    this.db.raw
      .prepare(
        `INSERT INTO claimable_status (viewer_id, project_id, statuses, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (viewer_id, project_id) DO UPDATE SET statuses = excluded.statuses, updated_at = excluded.updated_at`,
      )
      .run(viewer, projectId, JSON.stringify(statuses), at);
  }

  getBacklogFilter(viewer: ViewerId, projectId: string): SavedBacklogFilter | null {
    const row = this.db.raw.prepare("SELECT filter FROM backlog_filter WHERE viewer_id = ? AND project_id = ?").get(viewer, projectId) as { filter: string } | undefined;
    return row ? (JSON.parse(row.filter) as SavedBacklogFilter) : null;
  }

  saveBacklogFilter(viewer: ViewerId, projectId: string, filter: SavedBacklogFilter | null, at: string): void {
    if (filter === null) {
      this.db.raw.prepare("DELETE FROM backlog_filter WHERE viewer_id = ? AND project_id = ?").run(viewer, projectId);
      return;
    }
    const json = JSON.stringify({ state: filter.state, statuses: filter.statuses, labels: filter.labels, unassigned: filter.unassigned, claimable: filter.claimable });
    this.db.raw
      .prepare(
        `INSERT INTO backlog_filter (viewer_id, project_id, filter, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (viewer_id, project_id) DO UPDATE SET filter = excluded.filter, updated_at = excluded.updated_at`,
      )
      .run(viewer, projectId, json, at);
  }

  /** (181) Còn hàng nào trong bảng `issue` không (kể cả của board đã bỏ); chỉ `startup` dùng, ngoài port. */
  hasIssues(): boolean {
    return this.db.raw.prepare("SELECT 1 FROM issue LIMIT 1").get() !== undefined;
  }

  removeProject(id: string, at: string): void {
    this.db.raw.prepare("UPDATE tracked_project SET removed_at = ? WHERE id = ?").run(at, id);
  }

  markProjectRemoved(id: string, at: string): void {
    this.db.raw.prepare("UPDATE tracked_project SET removed_at = ?, baselined_at = NULL, last_polled_at = NULL, last_poll_finished_at = NULL, last_poll_status = NULL, last_poll_reason = NULL WHERE id = ?").run(at, id);
    this.saveBoardScan(id, SCANNING);
  }

  purgeIssues(issueIds: readonly string[]): void {
    // Bảng con trước (FK sang `issue`), `issue` cuối cùng.
    const tables = ["content", "issue_card", "issue_read_mark", "issue_assignee_set", "issue_label_set", "issue_interest", "issue_inbox_pin", "issue_sub_issue", "issue_relation", "project_issue", "issue"] as const;
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      for (const table of tables) {
        const column = table === "issue" ? "id" : table === "issue_sub_issue" ? "parent_id" : "issue_id";
        this.db.raw.prepare(`DELETE FROM ${table} WHERE ${column} IN (${marks})`).run(...chunk);
      }
    }
  }

  deleteProjectIssue(projectId: string, issueId: string): void {
    this.db.raw.prepare("DELETE FROM project_issue WHERE project_id = ? AND issue_id = ?").run(projectId, issueId);
  }

  deleteViewingProjectsOf(projectId: string): void {
    this.db.raw.prepare("DELETE FROM viewing_project WHERE project_id = ?").run(projectId);
  }

  recordProjectPoll(projectId: string, record: ProjectPollRecord): void {
    this.db.raw
      .prepare("UPDATE tracked_project SET last_poll_finished_at = ?, last_poll_status = ?, last_poll_reason = ? WHERE id = ?")
      .run(record.finishedAt, record.status, record.reason ?? null, projectId);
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
    const rows = this.db.raw
      .prepare("SELECT i.* FROM issue i JOIN project_issue pi ON pi.issue_id = i.id WHERE pi.project_id = ? ORDER BY i.id")
      .all(projectId) as unknown as IssueRow[];
    return rows.map(toIssue);
  }

  getIssues(ids: readonly string[]): Map<string, StoredIssue> {
    const out = new Map<string, StoredIssue>();
    for (const chunk of chunks(ids)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw.prepare(`SELECT * FROM issue WHERE id IN (${marks})`).all(...chunk) as unknown as IssueRow[];
      for (const r of rows) out.set(r.id, toIssue(r));
    }
    return out;
  }

  listBoardsOf(issueIds: readonly string[]): IssueBoard[] {
    const out: IssueBoard[] = [];
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(
          `SELECT pi.project_id, pi.issue_id, pi.closed, pi.on_board, pi.status, p.removed_at, p.baselined_at, p.scan_state
           FROM project_issue pi JOIN tracked_project p ON p.id = pi.project_id
           WHERE pi.issue_id IN (${marks}) ORDER BY p.seq, pi.issue_id`,
        )
        .all(...chunk) as unknown as Array<{ project_id: string; issue_id: string; closed: number; on_board: number; status: string | null; removed_at: string | null; baselined_at: string | null; scan_state: BoardScanState }>;
      for (const r of rows) {
        out.push({
          projectId: r.project_id,
          issueId: r.issue_id,
          closed: r.closed === 1,
          onBoard: r.on_board === 1,
          status: r.status,
          projectActive: r.removed_at === null,
          projectScanned: r.removed_at === null && r.scan_state === "on",
          projectBaselined: r.baselined_at !== null,
        });
      }
    }
    return out;
  }

  saveProjectIssue(row: ProjectIssue): void {
    // 054a: `status` vắng thì hàng đã có giữ Status đang lưu.
    const setStatus = row.status !== undefined ? ", status = excluded.status" : "";
    this.db.raw
      .prepare(
        `INSERT INTO project_issue (project_id, issue_id, closed, on_board, status) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (project_id, issue_id) DO UPDATE SET closed = excluded.closed, on_board = excluded.on_board${setStatus}`,
      )
      .run(row.projectId, row.issueId, row.closed ? 1 : 0, row.onBoard ? 1 : 0, row.status ?? null);
  }

  getRelations(issueIds: readonly string[]): Map<string, IssueRelations> {
    const out = new Map<string, IssueRelations>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const heads = this.db.raw.prepare(`SELECT * FROM issue_relation WHERE issue_id IN (${marks})`).all(...chunk) as unknown as RelationRow[];
      if (heads.length === 0) continue;
      const kids = this.db.raw
        .prepare(`SELECT * FROM issue_sub_issue WHERE parent_id IN (${marks}) ORDER BY parent_id, position`)
        .all(...chunk) as unknown as SubIssueRow[];
      const nodesOf = new Map<string, Array<RelatedIssueRef | null>>();
      for (const k of kids) {
        const list = nodesOf.get(k.parent_id) ?? [];
        list.push(k.child_node_id === null ? null : { nodeId: k.child_node_id, repo: k.repo!, number: k.number!, url: k.url!, title: k.title!, state: k.state! });
        nodesOf.set(k.parent_id, list);
      }
      for (const h of heads) {
        const parent: RelatedIssueRef | null =
          h.parent_node_id === null
            ? null
            : { nodeId: h.parent_node_id, repo: h.parent_repo!, number: h.parent_number!, url: h.parent_url!, title: h.parent_title!, state: h.parent_state! };
        out.set(h.issue_id, { parent, subIssues: { total: h.sub_issue_total, nodes: nodesOf.get(h.issue_id) ?? [] } });
      }
    }
    return out;
  }

  saveRelations(issueId: string, relations: IssueRelations): void {
    const p = relations.parent;
    this.db.raw
      .prepare(
        `INSERT INTO issue_relation (issue_id, parent_node_id, parent_repo, parent_number, parent_url, parent_title, parent_state, sub_issue_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (issue_id) DO UPDATE SET parent_node_id = excluded.parent_node_id, parent_repo = excluded.parent_repo,
           parent_number = excluded.parent_number, parent_url = excluded.parent_url, parent_title = excluded.parent_title,
           parent_state = excluded.parent_state, sub_issue_total = excluded.sub_issue_total`,
      )
      .run(issueId, p?.nodeId ?? null, p?.repo ?? null, p?.number ?? null, p?.url ?? null, p?.title ?? null, p?.state ?? null, relations.subIssues.total);
    this.db.raw.prepare("DELETE FROM issue_sub_issue WHERE parent_id = ?").run(issueId);
    const ins = this.db.raw.prepare("INSERT INTO issue_sub_issue (parent_id, position, child_node_id, repo, number, url, title, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    relations.subIssues.nodes.forEach((n, position) => {
      ins.run(issueId, position, n?.nodeId ?? null, n?.repo ?? null, n?.number ?? null, n?.url ?? null, n?.title ?? null, n?.state ?? null);
    });
  }

  setOnBoard(projectId: string, presentIssueIds: readonly string[]): void {
    const present = new Set(presentIssueIds);
    const rows = this.db.raw.prepare("SELECT issue_id, on_board FROM project_issue WHERE project_id = ?").all(projectId) as Array<{ issue_id: string; on_board: number }>;
    const update = this.db.raw.prepare("UPDATE project_issue SET on_board = ? WHERE project_id = ? AND issue_id = ?");
    for (const r of rows) {
      const want = present.has(r.issue_id) ? 1 : 0;
      if (want !== r.on_board) update.run(want, projectId, r.issue_id);
    }
  }

  listIssueCards(issueIds: readonly string[]): Map<string, IssueCard> {
    const out = new Map<string, IssueCard>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw.prepare(`SELECT * FROM issue_card WHERE issue_id IN (${marks})`).all(...chunk) as unknown as IssueCardRow[];
      for (const row of rows) out.set(row.issue_id, toCard(row));
    }
    return out;
  }

  saveIssueCard(card: IssueCard): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue_card (issue_id, repo, number, url, title, gh_updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (issue_id) DO UPDATE SET repo = excluded.repo, number = excluded.number, url = excluded.url, title = excluded.title, gh_updated_at = excluded.gh_updated_at`,
      )
      .run(card.issueId, card.repo, card.number, card.url, card.title, card.ghUpdatedAt);
  }

  listOnBoard(projectId: string): OnBoardIssue[] {
    const rows = this.db.raw
      .prepare(
        `SELECT i.*, pi.closed AS pi_closed, pi.status AS pi_status, c.repo AS c_repo, c.number AS c_number, c.url AS c_url, c.title AS c_title, c.gh_updated_at AS c_updated,
                a.logins AS a_logins, a.total AS a_total, l.labels AS l_labels
         FROM project_issue pi
         JOIN tracked_project p ON p.id = pi.project_id AND p.removed_at IS NULL
         JOIN issue i ON i.id = pi.issue_id
         LEFT JOIN issue_card c ON c.issue_id = i.id
         LEFT JOIN issue_assignee_set a ON a.issue_id = i.id
         LEFT JOIN issue_label_set l ON l.issue_id = i.id
         WHERE pi.project_id = ? AND pi.on_board = 1
         ORDER BY i.id`,
      )
      .all(projectId) as unknown as Array<
      IssueRow & {
        pi_closed: number;
        pi_status: string | null;
        c_repo: string | null;
        c_number: number | null;
        c_url: string | null;
        c_title: string | null;
        c_updated: string | null;
        a_logins: string | null;
        a_total: number | null;
        l_labels: string | null;
      }
    >;
    return rows.map((r) => ({
      issue: toIssue(r),
      closedOnBoard: r.pi_closed === 1,
      card:
        r.c_repo !== null && r.c_number !== null && r.c_url !== null && r.c_title !== null && r.c_updated !== null
          ? { issueId: r.id, repo: r.c_repo, number: r.c_number, url: r.c_url, title: r.c_title, ghUpdatedAt: r.c_updated }
          : null,
      status: r.pi_status,
      assigneeSet: r.a_logins !== null && r.a_total !== null ? { logins: JSON.parse(r.a_logins) as string[], total: r.a_total } : null,
      labels: r.l_labels !== null ? (JSON.parse(r.l_labels) as string[]) : null,
    }));
  }

  setIssueClosed(issueId: string, closed: boolean, at: string): void {
    if (closed) this.db.raw.prepare("UPDATE issue SET closed = 1, closed_since = COALESCE(closed_since, ?) WHERE id = ?").run(at, issueId);
    else this.db.raw.prepare("UPDATE issue SET closed = 0, closed_since = NULL WHERE id = ?").run(issueId);
  }

  startClosedSince(at: string): number {
    return Number(this.db.raw.prepare("UPDATE issue SET closed_since = ? WHERE closed = 1 AND closed_since IS NULL").run(at).changes);
  }

  getIssue(id: string): StoredIssue | undefined {
    const row = this.db.raw.prepare("SELECT * FROM issue WHERE id = ?").get(id) as IssueRow | undefined;
    return row && toIssue(row);
  }

  listLoadedIssues(filter: { onBoardOfProject?: string } = {}): StoredIssue[] {
    const rows =
      filter.onBoardOfProject === undefined
        ? (this.db.raw.prepare("SELECT * FROM issue WHERE contents_loaded = 1 ORDER BY id").all() as unknown as IssueRow[])
        : (this.db.raw
            .prepare(
              `SELECT i.* FROM issue i
               JOIN project_issue pi ON pi.issue_id = i.id AND pi.project_id = ? AND pi.on_board = 1
               JOIN tracked_project p ON p.id = pi.project_id AND p.removed_at IS NULL
               WHERE i.contents_loaded = 1
               ORDER BY i.id`,
            )
            .all(filter.onBoardOfProject) as unknown as IssueRow[]);
    return rows.map(toIssue);
  }

  setListening(issueId: string, listening: boolean | null): void {
    this.db.raw.prepare("UPDATE issue SET listening = ? WHERE id = ?").run(listening === null ? null : listening ? 1 : 0, issueId);
  }

  saveIssue(issue: StoredIssue): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, repo, number, url, assignees)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET gh_updated_at = excluded.gh_updated_at,
           closed = excluded.closed, contents_loaded = excluded.contents_loaded, repo = excluded.repo,
           number = excluded.number, url = excluded.url, assignees = excluded.assignees,
           closed_since = CASE WHEN excluded.closed = 0 THEN NULL ELSE closed_since END`,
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

  listClosedWithContents(): StoredIssue[] {
    return (this.db.raw.prepare(`SELECT * FROM issue WHERE closed = 1 AND closed_since IS NOT NULL AND contents_loaded = 1 AND NOT (${CLEANED_SQL})`).all() as unknown as IssueRow[]).map(toIssue);
  }

  cleanContents(issueIds: readonly string[], at: string): void {
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      this.db.raw.prepare(`DELETE FROM content WHERE kind <> 'title' AND issue_id IN (${marks})`).run(...chunk);
      this.db.raw.prepare(`UPDATE issue SET contents_cleaned_at = ? WHERE id IN (${marks})`).run(at, ...chunk);
    }
  }

  restoreContents(issueId: string): void {
    this.db.raw.prepare("UPDATE issue SET contents_cleaned_at = NULL WHERE id = ?").run(issueId);
  }

  setContentsFetched(issueId: string, at: string): void {
    this.db.raw.prepare("UPDATE issue SET contents_fetched_at = ? WHERE id = ?").run(at, issueId);
  }

  countCleaned(): number {
    return (this.db.raw.prepare(`SELECT count(*) AS n FROM issue WHERE ${CLEANED_SQL}`).get() as { n: number }).n;
  }

  cleanableBytesOf(issueIds: readonly string[]): Map<string, number> {
    const rows = this.rowsOf<{ issue_id: string; bytes: number }>(issueIds, (marks) => `SELECT issue_id, SUM(octet_length(text)) AS bytes FROM content WHERE kind <> 'title' AND issue_id IN (${marks}) GROUP BY issue_id`);
    return new Map(rows.map((r) => [r.issue_id, r.bytes]));
  }

  pinnedIssues(issueIds: readonly string[]): Set<string> {
    return new Set(this.rowsOf<{ issue_id: string }>(issueIds, (marks) => `SELECT DISTINCT issue_id FROM issue_inbox_pin WHERE issue_id IN (${marks})`).map((r) => r.issue_id));
  }

  markedUnreadIssues(issueIds: readonly string[]): Set<string> {
    return new Set(this.rowsOf<{ issue_id: string }>(issueIds, (marks) => `SELECT DISTINCT issue_id FROM issue_read_mark WHERE unread_since IS NOT NULL AND issue_id IN (${marks})`).map((r) => r.issue_id));
  }

  listManualInterests(issueIds: readonly string[]): Map<string, Map<ViewerId, ManualInterest>> {
    const out = new Map<string, Map<ViewerId, ManualInterest>>();
    for (const r of this.rowsOf<{ issue_id: string; viewer_id: string; state: ManualInterest["state"]; at: string }>(issueIds, (marks) => `SELECT issue_id, viewer_id, state, at FROM issue_interest WHERE issue_id IN (${marks})`)) {
      const byViewer = out.get(r.issue_id) ?? new Map<ViewerId, ManualInterest>();
      out.set(r.issue_id, byViewer.set(r.viewer_id, { state: r.state, at: r.at }));
    }
    return out;
  }

  listLastTranslatedAt(issueIds: readonly string[]): Map<string, string> {
    const rows = this.rowsOf<{ id: string; at: string }>(issueIds, (marks) => `SELECT id, last_translated_at AS at FROM issue WHERE last_translated_at IS NOT NULL AND id IN (${marks})`);
    return new Map(rows.map((r) => [r.id, r.at]));
  }

  /** Đọc theo lô một câu chỉ nhận danh sách id. */
  private rowsOf<R>(ids: readonly string[], sql: (marks: string) => string): R[] {
    return [...chunks(ids)].flatMap((chunk) => this.db.raw.prepare(sql(chunk.map(() => "?").join(", "))).all(...chunk) as unknown as R[]);
  }

  contentBytesOf(issueIds: readonly string[]): number {
    let bytes = 0;
    for (const chunk of chunks(issueIds)) {
      const row = this.db.raw.prepare(`SELECT COALESCE(SUM(octet_length(text)), 0) AS bytes FROM content WHERE issue_id IN (${chunk.map(() => "?").join(", ")})`).get(...chunk) as { bytes: number };
      bytes += row.bytes;
    }
    return bytes;
  }

  listTitles(issueIds: readonly string[]): Array<Content & { issueId: string }> {
    const out: Array<Content & { issueId: string }> = [];
    for (let i = 0; i < issueIds.length; i += 500) {
      const chunk = issueIds.slice(i, i + 500);
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT * FROM content WHERE kind = 'title' AND issue_id IN (${marks}) ORDER BY rowid`)
        .all(...chunk) as unknown as ContentRow[];
      out.push(...rows.map(toContent));
    }
    return out;
  }

  upsertContents(issueId: string, contents: readonly Content[]): void {
    const stmt = this.db.raw.prepare(
      `INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at, mentions)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET issue_id = excluded.issue_id, kind = excluded.kind, gh_id = excluded.gh_id,
         author = excluded.author, text = excluded.text, hash = excluded.hash,
         gh_created_at = excluded.gh_created_at, gh_updated_at = excluded.gh_updated_at, mentions = excluded.mentions`,
    );
    for (const c of contents) stmt.run(c.id, issueId, c.kind, c.ghId, c.author, c.text, c.hash, c.ghCreatedAt, c.ghUpdatedAt, JSON.stringify(c.mentions));
  }

  getAssigneeSets(issueIds: readonly string[]): Map<string, AssigneeSet> {
    const out = new Map<string, AssigneeSet>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT issue_id, logins, total FROM issue_assignee_set WHERE issue_id IN (${marks})`)
        .all(...chunk) as unknown as Array<{ issue_id: string; logins: string; total: number }>;
      for (const r of rows) out.set(r.issue_id, { logins: JSON.parse(r.logins) as string[], total: r.total });
    }
    return out;
  }

  saveAssigneeSet(issueId: string, set: AssigneeSet, observedAt: string): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue_assignee_set (issue_id, logins, total, observed_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (issue_id) DO UPDATE SET logins = excluded.logins, total = excluded.total, observed_at = excluded.observed_at`,
      )
      .run(issueId, JSON.stringify(set.logins), set.total, observedAt);
  }

  getLabelSets(issueIds: readonly string[]): Map<string, LabelSet> {
    const out = new Map<string, LabelSet>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT issue_id, labels, total FROM issue_label_set WHERE issue_id IN (${marks})`)
        .all(...chunk) as unknown as Array<{ issue_id: string; labels: string; total: number }>;
      for (const r of rows) out.set(r.issue_id, { names: JSON.parse(r.labels) as string[], total: r.total });
    }
    return out;
  }

  saveLabelSet(issueId: string, set: LabelSet, observedAt: string): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue_label_set (issue_id, labels, total, observed_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (issue_id) DO UPDATE SET labels = excluded.labels, total = excluded.total, observed_at = excluded.observed_at`,
      )
      .run(issueId, JSON.stringify(set.names), set.total, observedAt);
  }

  listRelevanceContents(issueIds: readonly string[]): Map<string, RelevanceContent[]> {
    const out = new Map<string, RelevanceContent[]>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      // Chỉ cột siêu dữ liệu: không đọc `text` (105 D-6).
      const rows = this.db.raw
        .prepare(`SELECT issue_id, kind, author, mentions, gh_created_at, gh_updated_at FROM content WHERE issue_id IN (${marks}) ORDER BY rowid`)
        .all(...chunk) as unknown as Array<Pick<ContentRow, "issue_id" | "kind" | "author" | "mentions" | "gh_created_at" | "gh_updated_at">>;
      for (const r of rows) {
        const list = out.get(r.issue_id) ?? [];
        list.push({ kind: r.kind, author: r.author, mentions: parseMentions(r.mentions) ?? [], ghCreatedAt: r.gh_created_at, ghUpdatedAt: r.gh_updated_at });
        out.set(r.issue_id, list);
      }
    }
    return out;
  }

  getManualInterests(viewer: ViewerId, issueIds: readonly string[]): Map<string, ManualInterest> {
    const out = new Map<string, ManualInterest>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT issue_id, state, at FROM issue_interest WHERE viewer_id = ? AND issue_id IN (${marks})`)
        .all(viewer, ...chunk) as unknown as Array<{ issue_id: string; state: ManualInterest["state"]; at: string }>;
      for (const r of rows) out.set(r.issue_id, { state: r.state, at: r.at });
    }
    return out;
  }

  saveManualInterest(viewer: ViewerId, issueId: string, interest: ManualInterest): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue_interest (viewer_id, issue_id, state, at) VALUES (?, ?, ?, ?)
         ON CONFLICT (viewer_id, issue_id) DO UPDATE SET state = excluded.state, at = excluded.at`,
      )
      .run(viewer, issueId, interest.state, interest.at);
  }

  getInboxPins(viewer: ViewerId, issueIds: readonly string[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT issue_id, pinned_at FROM issue_inbox_pin WHERE viewer_id = ? AND issue_id IN (${marks})`)
        .all(viewer, ...chunk) as unknown as Array<{ issue_id: string; pinned_at: string }>;
      for (const r of rows) out.set(r.issue_id, r.pinned_at);
    }
    return out;
  }

  saveInboxPin(viewer: ViewerId, issueId: string, pinnedAt: string): boolean {
    const r = this.db.raw
      .prepare("INSERT INTO issue_inbox_pin (viewer_id, issue_id, pinned_at) VALUES (?, ?, ?) ON CONFLICT (viewer_id, issue_id) DO NOTHING")
      .run(viewer, issueId, pinnedAt);
    return Number(r.changes) > 0;
  }

  deleteInboxPin(viewer: ViewerId, issueId: string): void {
    this.db.raw.prepare("DELETE FROM issue_inbox_pin WHERE viewer_id = ? AND issue_id = ?").run(viewer, issueId);
  }

  listContentsWithoutMentions(limit: number): Array<{ id: string; kind: ContentKind; text: string }> {
    return this.db.raw.prepare("SELECT id, kind, text FROM content WHERE mentions IS NULL ORDER BY rowid LIMIT ?").all(limit) as unknown as Array<{
      id: string;
      kind: ContentKind;
      text: string;
    }>;
  }

  setContentMentions(contentId: string, mentions: readonly string[]): void {
    this.db.raw.prepare("UPDATE content SET mentions = ? WHERE id = ?").run(JSON.stringify(mentions), contentId);
  }

  lastSeen(projectId: string): string | null {
    const rows = this.db.raw
      .prepare("SELECT i.gh_updated_at FROM issue i JOIN project_issue pi ON pi.issue_id = i.id WHERE pi.project_id = ?")
      .all(projectId) as Array<{ gh_updated_at: string }>;
    let best: string | null = null;
    for (const { gh_updated_at } of rows) {
      if (best === null || Date.parse(gh_updated_at) > Date.parse(best)) best = gh_updated_at;
    }
    return best;
  }

  getLastTranslatedAt(issueId: string): string | null | undefined {
    const row = this.db.raw.prepare("SELECT last_translated_at FROM issue WHERE id = ?").get(issueId) as { last_translated_at: string | null } | undefined;
    return row?.last_translated_at;
  }

  setLastTranslatedAt(issueId: string, at: string): void {
    this.db.raw.prepare("UPDATE issue SET last_translated_at = ? WHERE id = ?").run(at, issueId);
  }

  getReadStart(viewer: ViewerId): string | null {
    const row = this.db.raw.prepare("SELECT started_at FROM viewer_read_start WHERE viewer_id = ?").get(viewer) as { started_at: string | null } | undefined;
    return row?.started_at ?? null;
  }

  startReadIfAbsent(viewer: ViewerId, startedAt: string): boolean {
    const result = this.db.raw.prepare("INSERT INTO viewer_read_start (viewer_id, started_at) VALUES (?, ?) ON CONFLICT (viewer_id) DO NOTHING").run(viewer, startedAt);
    return Number(result.changes) > 0;
  }

  getReadMark(viewer: ViewerId, issueId: string): ReadMark {
    const row = this.db.raw
      .prepare("SELECT read_up_to AS mark_read_up_to, unread_since AS mark_unread_since, assigned_at AS mark_assigned_at FROM issue_read_mark WHERE viewer_id = ? AND issue_id = ?")
      .get(viewer, issueId) as MarkColumns | undefined;
    return row ? markOf(row) : NO_READ_MARK;
  }

  saveReadMark(viewer: ViewerId, issueId: string, mark: ReadMark): void {
    this.db.raw
      .prepare(
        `INSERT INTO issue_read_mark (viewer_id, issue_id, read_up_to, unread_since, assigned_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (viewer_id, issue_id) DO UPDATE SET read_up_to = excluded.read_up_to, unread_since = excluded.unread_since, assigned_at = excluded.assigned_at`,
      )
      .run(viewer, issueId, mark.readUpTo, mark.unreadSince, mark.assignedAt);
  }

  getReadState(viewer: ViewerId, issueId: string): IssueReadState | undefined {
    const row = this.db.raw.prepare(`SELECT ${READ_STATE_COLUMNS} FROM issue i ${READ_STATE_JOIN} WHERE i.id = ?`).get(viewer, issueId) as ReadStateRow | undefined;
    return row && readStateFor({ lastTranslatedAt: row.last_translated_at }, markOf(row), this.getReadStart(viewer));
  }

  listReadStates(viewer: ViewerId, issueIds: readonly string[]): Map<string, IssueReadState> {
    const out = new Map<string, IssueReadState>();
    if (issueIds.length === 0) return out;
    const startedAt = this.getReadStart(viewer);
    for (const chunk of chunks(issueIds)) {
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.raw
        .prepare(`SELECT ${READ_STATE_COLUMNS} FROM issue i ${READ_STATE_JOIN} WHERE i.id IN (${marks})`)
        .all(viewer, ...chunk) as unknown as ReadStateRow[];
      for (const r of rows) out.set(r.id, readStateFor({ lastTranslatedAt: r.last_translated_at }, markOf(r), startedAt));
    }
    return out;
  }

  listUnread(viewer: ViewerId): Array<{ issue: StoredIssue; readState: IssueReadState }> {
    const startedAt = this.getReadStart(viewer);
    // Ứng viên: issue đã có bản dịch, có dấu chưa đọc hoặc dấu "vừa được assign" (105) của người xem; chưa đọc tính bằng
    // `readStateFor` (một nơi giữ quy tắc).
    const rows = this.db.raw
      .prepare(
        `SELECT i.*, ${MARK_COLUMNS} FROM issue i ${READ_STATE_JOIN}
         WHERE i.last_translated_at IS NOT NULL OR m.unread_since IS NOT NULL OR m.assigned_at IS NOT NULL ORDER BY i.id`,
      )
      .all(viewer) as unknown as Array<IssueRow & ReadStateRow>;
    const at = (s: IssueReadState): number => Date.parse(unreadAt(s) ?? "") || 0;
    return rows
      .map((r) => ({ issue: toIssue(r), readState: readStateFor({ lastTranslatedAt: r.last_translated_at }, markOf(r), startedAt) }))
      .filter((u) => isUnread(u.readState))
      .sort((a, b) => at(b.readState) - at(a.readState) || (a.issue.id < b.issue.id ? -1 : a.issue.id > b.issue.id ? 1 : 0));
  }

  countUnreadByProject(viewer: ViewerId): Map<string, number> {
    const unread = new Set(this.listUnread(viewer).map((u) => u.issue.id));
    const out = new Map<string, number>();
    if (unread.size === 0) return out;
    const rows = this.db.raw.prepare("SELECT project_id, issue_id FROM project_issue WHERE on_board = 1").all() as unknown as Array<{ project_id: string; issue_id: string }>;
    for (const r of rows) if (unread.has(r.issue_id)) out.set(r.project_id, (out.get(r.project_id) ?? 0) + 1);
    return out;
  }
}
