import { beforeEach, describe, expect, it } from "vitest";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import type { StoredIssue } from "../contexts/tracking/domain/issue.ts";
import type { RelatedIssueRef } from "../contexts/tracking/domain/issue-relations.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import { IssueSubIssuesQuery } from "./issue-sub-issues.ts";

const T = "2026-12-17T03:00:00.000Z";
const P1 = "org:fake/1";
const P2 = "org:fake/2";
const ALL: ProjectScope = { kind: "all" };
const ONLY_P1: ProjectScope = { kind: "only", projectIds: new Set([P1]) };
const ONLY_P2: ProjectScope = { kind: "only", projectIds: new Set([P2]) };

const url = (repo: string, n: number) => `https://ghes/${repo}/issues/${n}`;
const ref = (nodeId: string, number: number, over: Partial<RelatedIssueRef> = {}): RelatedIssueRef => ({
  nodeId, repo: "fake/repo", number, url: url(over.repo ?? "fake/repo", number), title: `GH ${nodeId}`, state: "OPEN", ...over,
});
const mark = (id: string, over: Partial<StoredIssue> = {}): StoredIssue => ({
  id, projectId: P1, ghUpdatedAt: T, closed: false, contentsLoaded: false, repo: null, number: null, url: null, assignees: null, ...over,
});
const title = (issueId: string, text: string): Content => ({
  id: `title:${issueId}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T, mentions: [],
});

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let query: IssueSubIssuesQuery;

/** Issue của app nằm trên các board đã cho (Status theo board), kèm thẻ repo `fake/repo`. */
function seed(id: string, number: number, boards: Array<[string, string | null]>, over: Partial<StoredIssue> = {}) {
  tracking.saveIssue(mark(id, { projectId: boards[0]?.[0] ?? P1, ...over }));
  for (const [projectId, status] of boards) tracking.saveProjectIssue({ projectId, issueId: id, closed: over.closed ?? false, onBoard: true, status });
  tracking.saveIssueCard({ issueId: id, repo: "fake/repo", number, url: url("fake/repo", number), title: `card ${id}`, ghUpdatedAt: T });
}

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  query = new IssueSubIssuesQuery({ tracking, jobs, unitOfWork: new SqliteUnitOfWork(db) });
  tracking.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
  tracking.ensureProject({ id: P2, owner: "fake", ownerType: "org", number: 2 });
  // A (cha) trên P1; con theo thứ tự: C (đóng), B (đã tải + dịch), X (ngoài board, cùng repo), Y (ngoài board, khác repo), Q (P2), null.
  seed("A", 1, [[P1, "Todo"]]);
  seed("B", 2, [[P1, "Doing"]], { contentsLoaded: true, repo: "fake/repo", number: 2, url: url("fake/repo", 2), assignees: ["bob"] });
  seed("C", 3, [[P1, "Done"]], { closed: true });
  seed("Q", 20, [[P2, "Todo"]], { projectId: P2 });
  tracking.saveRelations("A", {
    parent: null,
    subIssues: { total: 7, nodes: [ref("C", 3, { state: "CLOSED" }), ref("B", 2), ref("X", 10), ref("Y", 11, { repo: "fake/other" }), ref("Q", 20), null] },
  });
  tracking.saveRelations("B", { parent: ref("A", 1), subIssues: { total: 0, nodes: [] } });
});

describe("054a IssueSubIssuesQuery", () => {
  it("issue không có, ngoài phạm vi → undefined; chưa quan sát → parent null, subIssues null (AC-11)", () => {
    expect(query.get("KHONG_CO", ALL)).toBeUndefined();
    expect(query.get("Q", ONLY_P1)).toBeUndefined();
    expect(query.get("C", ALL)).toEqual({ issueId: "C", parent: null, subIssues: null });
  });

  it("AC-12 admin: thứ tự GitHub, in_app đủ trường (title Việt, Status, assignee, số con), off_board từ dữ liệu quan hệ, null đếm inaccessible", () => {
    tracking.upsertContents("B", [title("B", "B の題")]);
    jobs.enqueue({ projectId: P1, issueId: "B", contentIds: ["title:B"], reason: "new_issue", occurredAt: T });
    const job = jobs.claimNext(T)!;
    jobs.complete(job.id, [{ contentId: "title:B", issueId: "B", sourceHash: contentHash("B の題"), text: "Tiêu đề B", model: null, translatedAt: T }]);
    tracking.saveAssigneeSet("B", { logins: ["alice"], total: 1 }, T);

    const view = query.get("A", ALL)!;
    expect(view.parent).toBeNull();
    expect(view.subIssues).toMatchObject({ total: 7, hidden: 0, inaccessible: 1 });
    expect(view.subIssues!.items.map((i) => (i.kind === "in_app" ? i.id : `off:${i.number}`))).toEqual(["C", "B", "off:10", "off:11", "Q"]);
    expect(view.subIssues!.items[0]).toMatchObject({ kind: "in_app", closed: true, status: "Done", titleSource: "card C", assignees: [], subIssueCount: null });
    expect(view.subIssues!.items[1]).toEqual({
      kind: "in_app", id: "B", repo: "fake/repo", number: 2, url: url("fake/repo", 2), titleSource: "B の題",
      titleTranslation: { text: "Tiêu đề B", stale: false }, closed: false, status: "Doing", assignees: ["alice"], contentsLoaded: true, subIssueCount: 0,
    });
    expect(view.subIssues!.items[3]).toEqual({ kind: "off_board", repo: "fake/other", number: 11, url: url("fake/other", 11), title: "GH Y", closed: false });
    expect(view.subIssues!.items[4]).toMatchObject({ kind: "in_app", id: "Q", status: "Todo" });
  });

  it("titleSource: nội dung title > thẻ > title trong quan hệ; assignees: tập quét > issue.assignees > []; bản dịch cũ → stale", () => {
    tracking.saveIssue(mark("D", { assignees: ["carol"] }));
    tracking.saveProjectIssue({ projectId: P1, issueId: "D", closed: false, onBoard: true });
    tracking.saveRelations("A", { parent: null, subIssues: { total: 2, nodes: [ref("D", 4), ref("B", 2)] } });
    tracking.upsertContents("B", [title("B", "新")]);
    jobs.enqueue({ projectId: P1, issueId: "B", contentIds: ["title:B"], reason: "new_issue", occurredAt: T });
    jobs.complete(jobs.claimNext(T)!.id, [{ contentId: "title:B", issueId: "B", sourceHash: "cu", text: "cũ", model: null, translatedAt: T }]);
    const [d, b] = query.get("A", ALL)!.subIssues!.items;
    expect(d).toMatchObject({ kind: "in_app", titleSource: "GH D", assignees: ["carol"], status: null });
    expect(b).toMatchObject({ titleSource: "新", titleTranslation: { text: "cũ", stale: true }, assignees: ["bob"] });
  });

  it("AC-3/AC-12 member chỉ P1: con trên P2 và con ngoài board khác repo chỉ đếm, không lộ; cùng repo thấy thẻ", () => {
    const view = query.get("A", ONLY_P1)!;
    expect(view.subIssues).toMatchObject({ total: 7, hidden: 2, inaccessible: 1 });
    expect(view.subIssues!.items.map((i) => i.kind)).toEqual(["in_app", "in_app", "off_board"]);
    const json = JSON.stringify(view);
    for (const leak of ["\"Q\"", "fake/other", "GH Y", url("fake/repo", 20)]) expect(json).not.toContain(leak);
  });

  it("cha: in_app / hidden (ngoài phạm vi) / off_board (đã rời mọi board đang theo dõi); không có cha → null", () => {
    expect(query.get("B", ALL)!.parent).toMatchObject({ kind: "in_app", id: "A", number: 1, status: "Todo", subIssueCount: 7 });
    tracking.saveRelations("B", { parent: ref("Q", 20), subIssues: { total: 0, nodes: [] } });
    expect(query.get("B", ONLY_P1)!.parent).toEqual({ kind: "hidden" });
    expect(query.get("B", ALL)!.parent).toMatchObject({ kind: "in_app", id: "Q" });
    tracking.saveRelations("B", { parent: ref("Z", 99, { title: "GH Z", state: "CLOSED" }), subIssues: { total: 0, nodes: [] } });
    expect(query.get("B", ONLY_P1)!.parent).toEqual({ kind: "off_board", repo: "fake/repo", number: 99, url: url("fake/repo", 99), title: "GH Z", closed: true });
  });

  it("AC-12 Status theo scopedBoardOf khi con trên hai board; board không đọc field → null", () => {
    tracking.saveProjectIssue({ projectId: P2, issueId: "B", closed: false, onBoard: true, status: "Review" });
    expect(query.get("A", ALL)!.subIssues!.items[1]).toMatchObject({ id: "B", status: "Doing" });
    tracking.saveProjectIssue({ projectId: P1, issueId: "A", closed: false, onBoard: true });
    tracking.saveProjectIssue({ projectId: P2, issueId: "A", closed: false, onBoard: true });
    expect(query.get("A", ONLY_P2)!.subIssues!.items.find((i) => i.kind === "in_app" && i.id === "B")).toMatchObject({ status: "Review" });
    tracking.saveProjectIssue({ projectId: P1, issueId: "B", closed: false, onBoard: true, status: null });
    expect(query.get("A", ALL)!.subIssues!.items[1]).toMatchObject({ id: "B", status: null });
  });

  it("issue con rời board của phạm vi member → thẻ off_board nếu cùng repo; admin vẫn in_app", () => {
    tracking.setOnBoard(P1, ["A", "B", "Q"]);
    const member = query.get("A", ONLY_P1)!.subIssues!.items;
    expect(member[0]).toEqual({ kind: "off_board", repo: "fake/repo", number: 3, url: url("fake/repo", 3), title: "GH C", closed: true });
    expect(query.get("A", ALL)!.subIssues!.items[0]).toMatchObject({ kind: "in_app", id: "C" });
  });
});
