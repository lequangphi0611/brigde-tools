import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { IssueListQuery } from "./issue-list.ts";
import { IssuePageQuery } from "./issue-page.ts";
import { UnreadQuery } from "./unread.ts";

const T = "2026-12-01T03:00:00.000Z";
const V = "user:1";
const at = (min: number) => new Date(Date.parse(T) + min * 60_000).toISOString();
const issue = (id: string, over = {}) => ({
  id, projectId: "p", ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 12, url: `https://ghes.example/${id}`, assignees: [], ...over,
});
const title = (id: string, text: string): Content => ({ id: `title:${id}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T });

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let unread: UnreadQuery;
let list: IssueListQuery;
let page: IssuePageQuery;
let clock: ControllableClock;
beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  clock = new ControllableClock();
  clock.set("2026-12-01T09:00:00.000Z");
  const deps = { tracking, jobs, pause: { isPaused: () => false, setPaused: () => {} }, unitOfWork: new SqliteUnitOfWork(db), clock };
  unread = new UnreadQuery(deps);
  list = new IssueListQuery(deps);
  page = new IssuePageQuery(deps);
  tracking.ensureProject({ id: "p", owner: "o", ownerType: "org", number: 1 });
  tracking.setProjectTitle("p", "Fake Project");
});

describe("UnreadQuery (006b)", () => {
  it("rỗng: count 0, items [], asOf = giờ Clock", () => {
    expect(unread.get({ viewer: V })).toEqual({ count: 0, items: [], asOf: "2026-12-01T09:00:00.000Z" });
  });

  it("count đủ, items giới hạn theo limit, mới nhất trước, có tên project; chưa dịch thì titleTranslation null", () => {
    for (const [i, id] of ["A", "B", "C"].entries()) {
      tracking.saveIssue(issue(id));
      tracking.upsertContents(id, [title(id, `title ${id}`)]);
      tracking.setLastTranslatedAt(id, at(i));
    }
    tracking.saveIssue(issue("R")); // đã đọc: không hiện
    const view = unread.get({ viewer: V }, 2);
    expect(view.count).toBe(3);
    expect(view.items.map((i) => i.id)).toEqual(["C", "B"]);
    expect(view.items[0]).toEqual({
      id: "C", repo: "acme/web", number: 12, titleSource: "title C", titleTranslation: null, projectTitle: "Fake Project", at: at(2),
    });
  });

  it("at = unreadSince khi đánh dấu chưa đọc tay (chưa từng có bản dịch mới)", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveReadMark(V, "A", { readUpTo: null, unreadSince: at(5) });
    expect(unread.get({ viewer: V }).items[0]?.at).toBe(at(5));
  });

  it("không đổi read state khi gọi nhiều lần", () => {
    tracking.saveIssue(issue("A"));
    tracking.setLastTranslatedAt("A", T);
    unread.get({ viewer: V });
    unread.get({ viewer: V });
    expect(tracking.listUnread(V)).toHaveLength(1);
    expect(tracking.getReadMark(V, "A")).toEqual({ readUpTo: null, unreadSince: null });
  });
});

describe("IssueListQuery / IssuePageQuery mở rộng read state (006b)", () => {
  it("dòng danh sách có unread + lastTranslatedAt; trang issue có read", () => {
    tracking.saveIssue(issue("A"));
    tracking.saveIssue(issue("B", { ghUpdatedAt: at(-10) }));
    for (const id of ["A", "B"]) tracking.saveProjectIssue({ projectId: "p", issueId: id, closed: false, onBoard: true });
    tracking.setLastTranslatedAt("A", at(1));
    const rows = list.list({ viewer: V, scope: { kind: "all" } }).issues;
    expect(rows.map((r) => [r.id, r.unread, r.lastTranslatedAt])).toEqual([["A", true, at(1)], ["B", false, null]]);
    expect(page.get("A", { kind: "all" }, V)?.read).toEqual({ unread: true, lastTranslatedAt: at(1) });
    expect(page.get("B", { kind: "all" }, V)?.read).toEqual({ unread: false, lastTranslatedAt: null });
  });
});
