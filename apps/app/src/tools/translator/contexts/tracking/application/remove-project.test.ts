import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import type { GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { contentHash, type Content } from "../domain/content.ts";
import type { ProjectAudienceOf, ProjectRemover } from "../domain/project-removal.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { AddProject } from "./add-project.ts";
import { PollCycle } from "./poll-cycle.ts";
import type { ProjectAudience } from "./project-audience.port.ts";
import { formatRemoveLine } from "./projects-line.ts";
import { PreviewProjectRemoval, RemoveProject } from "./remove-project.ts";

const P1 = "org:fake/1";
const P2 = "org:fake/2";
const T0 = "2026-12-01T00:00:00.000Z";
const NOW = "2026-12-16T05:00:00.000Z";
const only = (...ids: string[]): ProjectScope => ({ kind: "only", projectIds: new Set(ids) });
const MEM7: ProjectRemover = { userId: 7, scope: only(P2) };
const ADMIN: ProjectRemover = { userId: 1, scope: { kind: "all" } };
const TRACKING_TABLES = ["content", "issue_card", "issue_read_mark", "issue_assignee_set", "issue_interest", "issue_inbox_pin", "project_issue", "issue"] as const;

const content = (id: string, text: string, kind: Content["kind"] = "comment"): Content => ({
  id,
  kind,
  ghId: kind === "comment" ? id : null,
  author: kind === "comment" ? "u" : null,
  text,
  hash: contentHash(text),
  ghCreatedAt: kind === "comment" ? T0 : null,
  ghUpdatedAt: T0,
  mentions: [],
});

class FakeAudience implements ProjectAudience {
  viewers = new Map<string, ProjectAudienceOf>();
  names = new Map<number, string>();
  calls: string[][] = [];
  audienceOf(projectIds: readonly string[]): Map<string, ProjectAudienceOf> {
    this.calls.push([...projectIds]);
    return new Map(projectIds.flatMap((id) => (this.viewers.has(id) ? [[id, this.viewers.get(id)!] as const] : [])));
  }
  usernamesOf(userIds: readonly number[]): Map<number, string> {
    return new Map(userIds.flatMap((id) => (this.names.has(id) ? [[id, this.names.get(id)!] as const] : [])));
  }
}

describe("RemoveProject (120a AC-10)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let bus: RecordingEventBus;
  let audience: FakeAudience;
  let clock: ControllableClock;
  let remove: RemoveProject;
  let preview: PreviewProjectRemoval;

  const rows = (table: (typeof TRACKING_TABLES)[number], issueId: string) =>
    (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "issue" ? "id" : "issue_id"} = ?`).get(issueId) as { n: number }).n;
  const snapshot = () =>
    JSON.stringify([...TRACKING_TABLES, "tracked_project", "viewing_project", "project_self_grant"].map((t) => db.raw.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()));

  function seedIssue(id: string, boards: ReadonlyArray<{ projectId: string; closed: boolean }>, closed = false) {
    repo.saveIssue({
      id, projectId: boards[0]!.projectId, ghUpdatedAt: T0, closed, contentsLoaded: true, repo: "o/r", number: 1, url: `https://x/${id}`, assignees: ["a"],
    });
    for (const b of boards) repo.saveProjectIssue({ projectId: b.projectId, issueId: id, closed: b.closed, onBoard: true });
    repo.upsertContents(id, [content(`title:${id}`, "タイトル", "title"), content(`comment:${id}`, "本文")]);
    repo.saveIssueCard({ issueId: id, repo: "o/r", number: 1, url: `https://x/${id}`, title: "t", ghUpdatedAt: T0 });
    repo.saveReadMark("user:7", id, { readUpTo: T0, unreadSince: null, assignedAt: null });
    repo.saveAssigneeSet(id, { logins: ["a"], total: 1 }, T0);
    repo.saveManualInterest("user:7", id, { state: "on", at: T0 });
    repo.saveInboxPin("user:7", id, T0);
  }

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: T0 } });
    repo.markBaselined(P1, T0);
    repo.markBaselined(P2, T0);
    repo.setProjectTitle(P2, "Board 2");
    seedIssue("I_ONLY", [{ projectId: P2, closed: false }]);
    seedIssue("I_BOTH", [{ projectId: P1, closed: false }, { projectId: P2, closed: true }]);
    // Đóng trên P1, mở trên P2 → đóng hiệu lực false; gỡ P2 thì thành true.
    seedIssue("I_CLOSE", [{ projectId: P1, closed: true }, { projectId: P2, closed: false }]);
    repo.saveViewingProject("user:7", P2, T0);
    repo.saveViewingProject("user:8", P2, T0);
    repo.saveViewingProject("user:9", P1, T0);
    bus = new RecordingEventBus();
    audience = new FakeAudience();
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 0 });
    clock = new ControllableClock();
    clock.set(NOW);
    const deps = { repository: repo, audience };
    remove = new RemoveProject({ ...deps, unitOfWork: new SqliteUnitOfWork(db), publisher: bus, clock });
    preview = new PreviewProjectRemoval(deps);
  });

  it("member là người thêm gỡ P2: xoá I_ONLY ở tám bảng, I_BOTH/I_CLOSE chỉ mất hàng P2, closed tính lại", () => {
    expect(remove.run(2, MEM7)).toEqual({ kind: "removed", seq: 2, purged: 1, kept: 2 });
    for (const table of TRACKING_TABLES) expect(rows(table, "I_ONLY"), table).toBe(0);
    expect(repo.listBoardsOf(["I_BOTH", "I_CLOSE"]).map((b) => [b.issueId, b.projectId])).toEqual([
      ["I_BOTH", P1],
      ["I_CLOSE", P1],
    ]);
    expect(repo.getIssue("I_BOTH")?.closed).toBe(false);
    expect(repo.getIssue("I_CLOSE")?.closed).toBe(true);
    // 229: đóng hiệu lực vì board đang mở nó vừa bị gỡ → tính từ lúc gỡ.
    expect(repo.getIssue("I_CLOSE")?.closedSince).toBe(NOW);
    expect(repo.getIssue("I_BOTH")).not.toHaveProperty("closedSince");
    for (const table of ["content", "issue_card", "issue_read_mark", "issue_assignee_set", "issue_interest", "issue_inbox_pin"] as const) {
      expect(rows(table, "I_BOTH"), table).toBeGreaterThan(0);
    }
    expect(repo.listContents("I_BOTH").map((c) => c.text)).toEqual(["タイトル", "本文"]);
    expect(repo.getReadMark("user:7", "I_BOTH")).toEqual({ readUpTo: T0, unreadSince: null, assignedAt: null });
    expect(repo.getManualInterests("user:7", ["I_BOTH"]).get("I_BOTH")).toEqual({ state: "on", at: T0 });
    expect(repo.getInboxPins("user:7", ["I_BOTH"]).get("I_BOTH")).toBe(T0);
  });

  it("viewing_project không còn hàng trỏ P2; P2 có removed_at, baselined_at NULL, seq/addedBy/title giữ; đúng một ProjectRemoved", () => {
    remove.run(2, MEM7);
    expect(repo.getViewingProject("user:7")).toBeNull();
    expect(repo.getViewingProject("user:8")).toBeNull();
    expect(repo.getViewingProject("user:9")).toBe(P1);
    expect(repo.getProject(P2)).toMatchObject({ removedAt: NOW, baselinedAt: null, seq: 2, addedBy: { userId: 7, at: T0 }, title: "Board 2", source: "app" });
    expect(repo.getProject(P1)).toMatchObject({ removedAt: null, baselinedAt: T0 });
    expect(bus.published).toEqual([{ type: "ProjectRemoved", projectId: P2, removedBy: 7, purgedIssueIds: ["I_ONLY"], occurredAt: NOW }]);
    expect(audience.calls).toEqual([[P2]]);
  });

  it("hai lời gọi liên tiếp: lần sau project_not_found, không event", () => {
    remove.run(2, ADMIN);
    bus.reset();
    const before = snapshot();
    expect(remove.run(2, ADMIN)).toEqual({ kind: "project_not_found" });
    expect(snapshot()).toBe(before);
    expect(bus.published).toEqual([]);
  });

  it("denied / project_not_found → không ghi gì, không event", () => {
    const before = snapshot();
    expect(remove.run(1, ADMIN)).toEqual({ kind: "denied", reason: "config_project", seq: 1 });
    expect(remove.run(2, { userId: 8, scope: only(P2) })).toEqual({ kind: "denied", reason: "not_adder", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7, 8], activeInviteCount: 0 });
    expect(remove.run(2, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 1 });
    expect(remove.run(2, MEM7)).toEqual({ kind: "denied", reason: "shared_with_others", seq: 2 });
    expect(remove.run(1, { userId: 7, scope: only(P2) })).toEqual({ kind: "project_not_found" });
    expect(remove.run(99, ADMIN)).toEqual({ kind: "project_not_found" });
    expect(snapshot()).toBe(before);
    expect(bus.published).toEqual([]);
  });

  it("admin (all) gỡ được dù board còn member khác và link mời", () => {
    audience.viewers.set(P2, { memberIds: [7, 8], activeInviteCount: 2 });
    expect(remove.run(2, ADMIN)).toEqual({ kind: "removed", seq: 2, purged: 1, kept: 2 });
    expect(bus.published).toMatchObject([{ type: "ProjectRemoved", removedBy: 1 }]);
  });

  it("vắng trong kết quả audienceOf = không ai xem", () => {
    audience.viewers.clear();
    expect(remove.run(2, MEM7)).toMatchObject({ kind: "removed" });
  });

  it("board đã bỏ qua cấu hình (removedAt) → project_not_found", () => {
    repo.removeProject(P2, NOW);
    expect(remove.run(2, ADMIN)).toEqual({ kind: "project_not_found" });
  });

  it("handler ném → không đổi gì (rollback)", () => {
    const before = snapshot();
    bus.failWhen = (e) => e.type === "ProjectRemoved";
    expect(() => remove.run(2, MEM7)).toThrow();
    expect(snapshot()).toBe(before);
  });

  it("119 AC-9: gỡ board xoá mọi lượt tự cấp của board trong cùng transaction; lượt của board khác giữ; rollback giữ lịch sử", () => {
    repo.recordSelfGrant(P2, 8, T0);
    repo.recordSelfGrant(P2, 9, NOW);
    repo.recordSelfGrant(P1, 8, T0);
    const before = snapshot();
    bus.failWhen = (e) => e.type === "ProjectRemoved";
    expect(() => remove.run(2, ADMIN)).toThrow();
    expect(snapshot()).toBe(before);
    bus.failWhen = null;
    expect(remove.run(2, ADMIN)).toMatchObject({ kind: "removed", seq: 2 });
    expect(repo.listSelfGrants([P1, P2])).toEqual(new Map([[P1, [{ userId: 8, at: T0 }]]]));
  });

  it("board không có issue: gỡ được, purged 0, kept 0, event có purgedIssueIds rỗng", () => {
    repo.insertProject({ id: "org:fake/3", owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 1, at: T0 } });
    expect(remove.run(3, ADMIN)).toEqual({ kind: "removed", seq: 3, purged: 0, kept: 0 });
    expect(bus.published).toMatchObject([{ type: "ProjectRemoved", projectId: "org:fake/3", purgedIssueIds: [] }]);
  });

  it("sau khi gỡ: AddProject P2 → reactivated, seq 2, chưa quét (lastPolledAt/lastPoll null); PollCycle lấy mốc I_ONLY như issue chưa biết, không event", async () => {
    repo.markPolled(P2, T0);
    repo.recordProjectPoll(P2, { finishedAt: T0, status: "OK" });
    remove.run(2, MEM7);
    bus.reset();
    const add = new AddProject({
      repository: repo, unitOfWork: new SqliteUnitOfWork(db), ghHost: "ghes.example", owners: { list: () => [], replace: () => undefined }, publisher: bus, clock,
    });
    expect(add.run({ url: "https://ghes.example/orgs/fake/projects/2", statusField: "Status", closedStatuses: [] }, ADMIN)).toEqual({
      kind: "added", seq: 2, reactivated: true,
    });
    expect(repo.getProject(P2)).toMatchObject({ lastPolledAt: null, lastPoll: null, baselinedAt: null });
    bus.reset();
    const github = new FakeGitHub();
    const snap = (nodeId: string): GitHubIssueSnapshot => ({
      nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: "body", assignees: [], updatedAt: "2026-12-10T00:00:00Z", comments: [],
    });
    const project = { owner: "fake", ownerType: "org" as const, number: 2, statusField: "Status", closedStatuses: [] };
    github.seedBoard(project, { title: "Board 2", issues: [snap("I_ONLY"), snap("I_BOTH")] });
    const report = await new PollCycle({
      github, repository: repo, unitOfWork: new SqliteUnitOfWork(db), publisher: bus, clock, project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    }).run();
    expect(report.status).toBe("BASELINE");
    expect(bus.published).toEqual([]);
    expect(repo.getIssue("I_ONLY")).toMatchObject({ projectId: P2, contentsLoaded: false });
    expect(rows("content", "I_ONLY")).toBe(0);
    expect(repo.getProject(P2)?.baselinedAt).not.toBeNull();
  });

  it("AC-15: dòng log của kết quả gỡ không chứa owner/URL/title", () => {
    repo.insertProject({
      id: "org:acme-secret/4242", owner: "acme-secret", ownerType: "org", number: 4242, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: T0 },
    });
    repo.setProjectTitle("org:acme-secret/4242", "ボード秘密");
    const seq = repo.getProject("org:acme-secret/4242")!.seq;
    const remover = { userId: 7, scope: only("org:acme-secret/4242") };
    const lines = [
      formatRemoveLine(preview.run(seq, remover).kind === "ok" ? remove.run(seq, remover) : { kind: "project_not_found" }, 7, { grants: 1, invites: 0 }),
      formatRemoveLine(remove.run(seq, remover), 7),
      formatRemoveLine(remove.run(1, ADMIN), 1),
    ];
    expect(lines[0]).toBe(`[projects] REMOVE project=${seq} by=7 purged=0 kept=0 grants=1 invites=0`);
    for (const line of lines) expect(line).not.toMatch(/acme-secret|4242|ボード|https?:/);
  });
});

describe("PreviewProjectRemoval (120a D-3)", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  let audience: FakeAudience;
  let preview: PreviewProjectRemoval;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.insertProject({ id: P1, owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [], source: "config", addedBy: null });
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [], source: "app", addedBy: { userId: 7, at: T0 } });
    repo.setProjectTitle(P1, "Fake Project");
    for (const [id, boards] of [["I_ONLY", [P2]], ["I_BOTH", [P1, P2]]] as const) {
      repo.saveIssue({ id, projectId: boards[0], ghUpdatedAt: T0, closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null });
      for (const p of boards) repo.saveProjectIssue({ projectId: p, issueId: id, closed: false, onBoard: true });
    }
    audience = new FakeAudience();
    audience.viewers.set(P2, { memberIds: [7, 8], activeInviteCount: 0 });
    preview = new PreviewProjectRemoval({ repository: repo, audience });
  });

  it("admin: số issue xoá/giữ, số member mất quyền; không ghi gì", () => {
    const before = JSON.stringify(db.raw.prepare("SELECT * FROM project_issue").all());
    expect(preview.run(2, ADMIN)).toEqual({ kind: "ok", seq: 2, title: null, purge: 1, keep: 1, memberCount: 2 });
    expect(JSON.stringify(db.raw.prepare("SELECT * FROM project_issue").all())).toBe(before);
    expect(repo.getProject(P2)?.removedAt).toBeNull();
  });

  it("denied mang seq, title, reason; ngoài phạm vi / không có → project_not_found", () => {
    expect(preview.run(1, ADMIN)).toEqual({ kind: "denied", seq: 1, title: "Fake Project", reason: "config_project" });
    expect(preview.run(2, MEM7)).toEqual({ kind: "denied", seq: 2, title: null, reason: "shared_with_others" });
    expect(preview.run(2, { userId: 8, scope: only(P2) })).toEqual({ kind: "denied", seq: 2, title: null, reason: "not_adder" });
    expect(preview.run(1, MEM7)).toEqual({ kind: "project_not_found" });
    expect(preview.run(99, ADMIN)).toEqual({ kind: "project_not_found" });
    audience.viewers.set(P2, { memberIds: [7], activeInviteCount: 0 });
    expect(preview.run(2, MEM7)).toEqual({ kind: "ok", seq: 2, title: null, purge: 1, keep: 1, memberCount: 1 });
  });
});
