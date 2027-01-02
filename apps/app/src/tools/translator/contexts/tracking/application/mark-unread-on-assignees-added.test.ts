import { describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { trackedProjectId } from "../domain/issue.ts";
import type { IssueAssigneesChanged } from "../../../shared/events/tracking-events.ts";
import { NO_READ_MARK, readStateFor, unreadAt, isUnread } from "../domain/read-state.ts";
import { MarkUnreadOnAssigneesAdded } from "./mark-unread-on-assignees-added.ts";
import type { GitHubLoginOwners } from "./github-login-owners.port.ts";

const T = "2026-12-15T03:00:00.000Z";
const T2 = "2026-12-15T04:00:00.000Z";
const READ = { readUpTo: "2026-12-15T02:00:00.000Z", unreadSince: null, assignedAt: null };

/** Giả: khoá "dn-github" → u1 (đã khớp); mọi khoá khác không ai khớp. Ghi lại khoá được hỏi. */
class Owners implements Pick<GitHubLoginOwners, "matchedViewersOf"> {
  asked: string[][] = [];
  matchedViewersOf(keys: readonly string[]) {
    this.asked.push([...keys]);
    return keys.includes("dn-github") ? ["user:1"] : [];
  }
}

function setup() {
  const db = openAppStorage({ path: ":memory:" });
  const repo = new SqliteTrackingRepository(db);
  const owners = new Owners();
  const pid = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
  for (const id of ["I", "J"]) repo.saveIssue({ id, projectId: pid, ghUpdatedAt: "2026-12-15T01:00:00Z", closed: false, contentsLoaded: true, repo: "o/r", number: 1, url: "u", assignees: [] });
  for (const v of ["user:1", "user:2", "user:3"]) repo.saveReadMark(v, "I", READ);
  const handler = new MarkUnreadOnAssigneesAdded({ repository: repo, owners });
  const ev = (added: string[], occurredAt = T, removed: string[] = []): IssueAssigneesChanged => ({ type: "IssueAssigneesChanged", projectId: "P", issueId: "I", added, removed, occurredAt });
  return { db, repo, owners, handler, ev };
}

describe("105 AC-8 MarkUnreadOnAssigneesAdded", () => {
  it("chỉ người xem đã khớp có assignedAt = occurredAt; khoá chữ thường; lần sau thắng", () => {
    const { repo, owners, handler, ev } = setup();
    handler.handle(ev(["DN-GitHub", "fake-user", "x"]));
    expect(owners.asked).toEqual([["dn-github", "fake-user", "x"]]);
    expect(repo.getReadMark("user:1", "I")).toEqual({ ...READ, assignedAt: T });
    expect(repo.getReadMark("user:2", "I")).toEqual(READ);
    expect(repo.getReadMark("user:3", "I")).toEqual(READ);
    const state = readStateFor({ lastTranslatedAt: null }, repo.getReadMark("user:1", "I"), "2026-12-01T00:00:00.000Z");
    expect(isUnread(state)).toBe(true);
    expect(unreadAt(state)).toBe(T);

    handler.handle(ev(["dn-github"], T2));
    expect(repo.getReadMark("user:1", "I").assignedAt).toBe(T2);
  });

  it("added rỗng (chỉ removed) → không hỏi, không ghi; không ai khớp → không ghi hàng mới", () => {
    const { db, repo, owners, handler, ev } = setup();
    const count = () => (db.raw.prepare("SELECT count(*) n FROM issue_read_mark").get() as { n: number }).n;
    const before = count();
    handler.handle(ev([], T, ["dn-github"]));
    expect(owners.asked).toEqual([]);
    handler.handle({ ...ev(["nobody"]), issueId: "J" });
    expect(count()).toBe(before);
    expect(repo.getReadMark("user:1", "J")).toEqual(NO_READ_MARK);
  });
});
