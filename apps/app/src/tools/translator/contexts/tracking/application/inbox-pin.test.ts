import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { trackedProjectId, type StoredIssue } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { PinInboxIssue, UnpinInboxIssue } from "./inbox-pin.ts";
import { RemoveIssueInterest } from "./issue-interest.ts";
import { MarkIssueUnread } from "./mark-read.ts";

const MEMBER = "user:2";
const T1 = "2026-12-01T03:00:00.000Z";
const T2 = "2026-12-01T03:10:00.000Z";
const T3 = "2026-12-01T03:20:00.000Z";
const p1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const p2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
const ONLY_P1 = { kind: "only", projectIds: new Set([p1]) } as const;
const issue = (id: string, projectId: string, over: Partial<StoredIssue> = {}): StoredIssue => ({
  id, projectId, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: "u", assignees: [], ...over,
});

describe("111 AC-3 PinInboxIssue / UnpinInboxIssue", () => {
  let db: ReturnType<typeof openAppStorage>;
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  let clock: ControllableClock;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    clock = new ControllableClock();
    clock.set(T1);
    for (const [id, number] of [[p1, 1], [p2, 2]] as const) repo.ensureProject({ id, owner: "fake", ownerType: "org", number });
    repo.saveIssue(issue("I", p1));
    repo.saveIssue(issue("J", p2));
    repo.saveProjectIssue({ projectId: p1, issueId: "I", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: p2, issueId: "J", closed: false, onBoard: true });
  });
  const deps = () => ({ repository: repo, unitOfWork: uow, clock });
  const pins = () => db.raw.prepare("SELECT viewer_id, issue_id, pinned_at FROM issue_inbox_pin ORDER BY viewer_id, issue_id").all();
  const interests = () => db.raw.prepare("SELECT viewer_id, issue_id, state, at FROM issue_interest ORDER BY viewer_id, issue_id").all();
  /** Trạng thái không được đổi: issue (listening…), dấu đọc, mốc đọc, hàng đợi dịch. */
  const untouched = () => ({
    issue: repo.getIssue("I"),
    mark: repo.getReadMark(MEMBER, "I"),
    start: repo.getReadStart(MEMBER),
    jobs: db.raw.prepare("SELECT * FROM job ORDER BY rowid").all(),
  });

  it("ghim mới: ok, pinned_at = Clock, Quan tâm tay { on, cùng giờ }", () => {
    expect(new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1)).toEqual({ kind: "ok" });
    expect(pins()).toEqual([{ viewer_id: MEMBER, issue_id: "I", pinned_at: T1 }]);
    expect(repo.getManualInterests(MEMBER, ["I"])).toEqual(new Map([["I", { state: "on", at: T1 }]]));
  });

  it("ghim lặp sau Bỏ quan tâm: pinned_at giữ, Quan tâm tay giữ { off }; bỏ ghim không đổi Quan tâm, idempotent", () => {
    new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    clock.set(T2);
    expect(new RemoveIssueInterest(deps()).run(MEMBER, "I", ONLY_P1)).toEqual({ kind: "ok" });
    clock.set(T3);
    expect(new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1)).toEqual({ kind: "ok" });
    expect(pins()).toEqual([{ viewer_id: MEMBER, issue_id: "I", pinned_at: T1 }]);
    expect(repo.getManualInterests(MEMBER, ["I"])).toEqual(new Map([["I", { state: "off", at: T2 }]]));

    expect(new UnpinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1)).toEqual({ kind: "ok" });
    expect(pins()).toEqual([]);
    expect(repo.getManualInterests(MEMBER, ["I"])).toEqual(new Map([["I", { state: "off", at: T2 }]]));
    expect(new UnpinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1)).toEqual({ kind: "ok" });
  });

  it("bỏ ghim giữ Quan tâm on do ghim ghi", () => {
    new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    clock.set(T2);
    new UnpinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    expect(interests()).toEqual([{ viewer_id: MEMBER, issue_id: "I", state: "on", at: T1 }]);
  });

  it("ngoài phạm vi hoặc không có → issue_not_found, không ghi gì; phạm vi all nhận cả issue chỉ có mốc", () => {
    for (const run of [new PinInboxIssue(deps()), new UnpinInboxIssue(deps())]) {
      expect(run.run(MEMBER, "J", ONLY_P1)).toEqual({ kind: "issue_not_found" });
      expect(run.run(MEMBER, "khong-co", ONLY_P1)).toEqual({ kind: "issue_not_found" });
      expect(run.run(MEMBER, "khong-co", { kind: "all" })).toEqual({ kind: "issue_not_found" });
    }
    expect([pins(), interests()]).toEqual([[], []]);
    repo.saveIssue(issue("K", p2, { contentsLoaded: false }));
    expect(new PinInboxIssue(deps()).run("user:1", "K", { kind: "all" })).toEqual({ kind: "ok" });
    expect(pins()).toEqual([{ viewer_id: "user:1", issue_id: "K", pinned_at: T1 }]);
  });

  it("không đổi listening, dấu đọc, mốc đọc, assignedAt, hàng đợi", () => {
    repo.setListening("I", false);
    new MarkIssueUnread(deps()).run(MEMBER, "I", ONLY_P1);
    repo.startReadIfAbsent(MEMBER, T1);
    const before = untouched();
    clock.set(T2);
    new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    new UnpinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    new PinInboxIssue(deps()).run(MEMBER, "I", ONLY_P1);
    expect(untouched()).toEqual(before);
  });
});
