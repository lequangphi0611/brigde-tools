import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { trackedProjectId, type StoredIssue } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { RelistenIssue } from "./relisten-issue.ts";
import { UnlistenOnTranslationCancelled } from "./unlisten-on-translation-cancelled.ts";

const pid = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const issue = (id: string): StoredIssue => ({
  id, projectId: pid, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: "u", assignees: [],
});

describe("listening (006b)", () => {
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
    repo.saveIssue(issue("A"));
  });

  it("mặc định theo dõi (vắng); saveIssue không ghi đè listening", () => {
    expect(repo.getIssue("A")?.listening).toBeUndefined();
    repo.setListening("A", false);
    repo.saveIssue({ ...issue("A"), ghUpdatedAt: "2026-11-21T10:00:00Z" });
    expect(repo.getIssue("A")).toMatchObject({ listening: false, ghUpdatedAt: "2026-11-21T10:00:00Z" });
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
    expect(repo.listIssues(pid)[0]?.listening).toBe(false);
  });

  it("IssueTranslationCancelled qua bus → listening = false, idempotent, issue lạ không ném", () => {
    const bus = new InProcessEventBus();
    bus.subscribe("IssueTranslationCancelled", new UnlistenOnTranslationCancelled(repo).handle);
    bus.publish([{ type: "IssueTranslationCancelled", projectId: pid, issueId: "A", occurredAt: "2026-12-01T00:00:00.000Z" }]);
    bus.publish([{ type: "IssueTranslationCancelled", projectId: pid, issueId: "A", occurredAt: "2026-12-01T00:00:00.000Z" }]);
    bus.publish([{ type: "IssueTranslationCancelled", projectId: pid, issueId: "ZZ", occurredAt: "2026-12-01T00:00:00.000Z" }]);
    expect(repo.getIssue("A")?.listening).toBe(false);
  });

  it("RelistenIssue: listening về NULL; issue lạ → issue_not_found; không đụng cột khác", () => {
    repo.setListening("A", false);
    const uc = new RelistenIssue({ repository: repo, unitOfWork: uow });
    expect(uc.run("A")).toEqual({ kind: "ok" });
    expect(uc.run("A")).toEqual({ kind: "ok" });
    expect(repo.getIssue("A")).toEqual(issue("A"));
    expect(uc.run("nope")).toEqual({ kind: "issue_not_found" });
  });
});
