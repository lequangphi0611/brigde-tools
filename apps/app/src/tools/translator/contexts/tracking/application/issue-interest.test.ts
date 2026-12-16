import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { trackedProjectId, type StoredIssue } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { MarkIssueInterested, RemoveIssueInterest } from "./issue-interest.ts";
import { MarkIssueUnread } from "./mark-read.ts";
import { RelistenIssue } from "./relisten-issue.ts";

const MEMBER = "user:2";
const T = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T03:10:00.000Z";
const p1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const p2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
const ONLY_P1 = { kind: "only", projectIds: new Set([p1]) } as const;
const issue = (id: string, projectId: string, over: Partial<StoredIssue> = {}): StoredIssue => ({
  id, projectId, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: "u", assignees: [], ...over,
});

describe("106 AC-4 MarkIssueInterested / RemoveIssueInterest", () => {
  let db: ReturnType<typeof openAppStorage>;
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  let clock: ControllableClock;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    clock = new ControllableClock();
    clock.set(T);
    for (const [id, number] of [[p1, 1], [p2, 2]] as const) repo.ensureProject({ id, owner: "fake", ownerType: "org", number });
    repo.saveIssue(issue("I1", p1));
    repo.saveIssue(issue("I2", p2));
    repo.saveProjectIssue({ projectId: p1, issueId: "I1", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: p2, issueId: "I2", closed: false, onBoard: true });
  });
  const deps = () => ({ repository: repo, unitOfWork: uow, clock });
  const rows = () => db.raw.prepare("SELECT viewer_id, issue_id, state, at FROM issue_interest ORDER BY viewer_id, issue_id").all();

  it("Quan tâm trong phạm vi → { on, giờ Clock }, ok; ngoài phạm vi hoặc không có → issue_not_found, không ghi", () => {
    expect(new MarkIssueInterested(deps()).run(MEMBER, "I1", ONLY_P1)).toEqual({ kind: "ok" });
    expect(repo.getManualInterests(MEMBER, ["I1"])).toEqual(new Map([["I1", { state: "on", at: T }]]));
    expect(new MarkIssueInterested(deps()).run(MEMBER, "I2", ONLY_P1)).toEqual({ kind: "issue_not_found" });
    expect(new MarkIssueInterested(deps()).run(MEMBER, "khong-co", ONLY_P1)).toEqual({ kind: "issue_not_found" });
    expect(new RemoveIssueInterest(deps()).run(MEMBER, "I2", ONLY_P1)).toEqual({ kind: "issue_not_found" });
    expect(rows()).toEqual([{ viewer_id: MEMBER, issue_id: "I1", state: "on", at: T }]);
  });

  it("Bỏ quan tâm ghi { off, T' }; bấm lại ghi đè; phạm vi all nhận mọi issue, cả issue chỉ có mốc", () => {
    new MarkIssueInterested(deps()).run(MEMBER, "I1", ONLY_P1);
    clock.set(T2);
    expect(new RemoveIssueInterest(deps()).run(MEMBER, "I1", ONLY_P1)).toEqual({ kind: "ok" });
    expect(repo.getManualInterests(MEMBER, ["I1"])).toEqual(new Map([["I1", { state: "off", at: T2 }]]));
    repo.saveIssue(issue("I3", p2, { contentsLoaded: false }));
    expect(new MarkIssueInterested(deps()).run("user:1", "I3", { kind: "all" })).toEqual({ kind: "ok" });
    expect(rows()).toHaveLength(2);
  });

  it("không đổi listening, dấu đọc, mốc đọc; Theo dõi lại không đổi bản ghi Quan tâm", () => {
    repo.setListening("I1", false);
    new MarkIssueUnread(deps()).run(MEMBER, "I1", ONLY_P1);
    repo.startReadIfAbsent(MEMBER, T);
    const before = { issue: repo.getIssue("I1"), mark: repo.getReadMark(MEMBER, "I1"), start: repo.getReadStart(MEMBER) };
    clock.set(T2);
    new MarkIssueInterested(deps()).run(MEMBER, "I1", ONLY_P1);
    new RemoveIssueInterest(deps()).run(MEMBER, "I1", ONLY_P1);
    expect({ issue: repo.getIssue("I1"), mark: repo.getReadMark(MEMBER, "I1"), start: repo.getReadStart(MEMBER) }).toEqual(before);
    new MarkIssueInterested(deps()).run(MEMBER, "I1", ONLY_P1);
    expect(new RelistenIssue(deps()).run("I1")).toEqual({ kind: "ok" });
    expect(repo.getIssue("I1")?.listening).toBeUndefined();
    expect(repo.getManualInterests(MEMBER, ["I1"])).toEqual(new Map([["I1", { state: "on", at: T2 }]]));
  });
});
