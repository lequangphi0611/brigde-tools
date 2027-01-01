import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { contentHash, type Content } from "../domain/content.ts";
import { trackedProjectId, type StoredIssue } from "../domain/issue.ts";
import type { IssueRelations, RelatedIssueRef } from "../domain/issue-relations.ts";
import { SqliteTrackingRepository } from "./sqlite-tracking-repository.ts";

const ref = { owner: "fake", ownerType: "org" as const, number: 1 };
const pid = trackedProjectId(ref);

const issue = (over: Partial<StoredIssue> = {}): StoredIssue => ({
  id: "A",
  projectId: pid,
  ghUpdatedAt: "2026-11-20T10:00:00Z",
  closed: false,
  contentsLoaded: false,
  repo: null,
  number: null,
  url: null,
  assignees: null,
  ...over,
});

const content = (id: string, text: string, kind: Content["kind"] = "comment"): Content => ({
  id,
  kind,
  ghId: kind === "comment" ? id.replace("comment:", "") : null,
  author: kind === "comment" ? "u" : null,
  text,
  hash: contentHash(text),
  ghCreatedAt: kind === "comment" ? "2026-11-20T09:00:00Z" : null,
  ghUpdatedAt: "2026-11-20T10:00:00Z", mentions: [],
});

describe("migration 0003 + SqliteTrackingRepository", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
  });

  it("schemaVersion = số migration, có bảng tracked_project / issue / content", () => {
    expect(db.schemaVersion()).toBe(loadMigrations().length);
    expect(loadMigrations().some((m) => m.name === "0003-tracking")).toBe(true);
    const names = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["tracked_project", "issue", "content"]));
  });

  it("ensureProject: khởi tạo chưa lấy mốc, gọi lại không ghi đè", () => {
    expect(repo.getProject(pid)).toEqual({
      id: pid, ...ref, baselinedAt: null, lastPolledAt: null, title: null,
      statusField: "Status", closedStatuses: [], seq: 1, source: "config", removedAt: null, lastPoll: null, addedBy: null, restricted: false, scan: { state: "on", pausedAt: null, pausedBy: null, resumedAt: null },
    });
    repo.markBaselined(pid, "2026-01-01T00:00:00.000Z");
    repo.markPolled(pid, "2026-01-01T00:05:00.000Z");
    expect(repo.ensureProject({ id: pid, ...ref })).toMatchObject({ baselinedAt: "2026-01-01T00:00:00.000Z", lastPolledAt: "2026-01-01T00:05:00.000Z" });
    expect(repo.getProject("khac")).toBeUndefined();
  });

  it("AC-20: migration 0005 thêm title (null khi mới), setProjectTitle ghi đè", () => {
    expect(repo.ensureProject({ id: pid, ...ref }).title).toBeNull();
    repo.setProjectTitle(pid, "開発ボード");
    expect(repo.getProject(pid)?.title).toBe("開発ボード");
    repo.setProjectTitle(pid, "新ボード");
    expect(repo.getProject(pid)?.title).toBe("新ボード");
  });

  it("issue chỉ có mốc và issue đủ chi tiết được lưu/đọc đúng, saveIssue ghi đè", () => {
    repo.saveIssue(issue());
    expect(repo.getIssue("A")).toEqual(issue());
    const full = issue({ ghUpdatedAt: "2026-11-20T10:30:00Z", closed: true, contentsLoaded: true, repo: "o/r", number: 7, url: "https://x/7", assignees: ["a", "b"] });
    repo.saveIssue(full);
    expect(repo.getIssue("A")).toEqual(full);
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: true, onBoard: true });
    expect(repo.listIssues(pid)).toEqual([full]);
    expect(repo.getIssue("zzz")).toBeUndefined();
  });

  it("010 listLoadedIssues: mọi issue đã tải; onBoardOfProject loại onBoard false, project đã bỏ, chỉ-có-mốc", () => {
    const other = "org:fake/2";
    repo.ensureProject({ id: other, owner: "fake", ownerType: "org", number: 2 });
    repo.saveIssue(issue({ id: "A", contentsLoaded: true }));
    repo.saveIssue(issue({ id: "B", contentsLoaded: true }));
    repo.saveIssue(issue({ id: "R", contentsLoaded: true }));
    repo.saveIssue(issue({ id: "E", contentsLoaded: false }));
    repo.saveIssue(issue({ id: "Z", projectId: other, contentsLoaded: true }));
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: other, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: pid, issueId: "B", closed: true, onBoard: true });
    repo.saveProjectIssue({ projectId: pid, issueId: "R", closed: false, onBoard: false });
    repo.saveProjectIssue({ projectId: pid, issueId: "E", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: other, issueId: "Z", closed: false, onBoard: true });
    const ids = (f?: { onBoardOfProject?: string }) => repo.listLoadedIssues(f).map((i) => i.id);
    expect(ids()).toEqual(["A", "B", "R", "Z"]);
    expect(ids({})).toEqual(["A", "B", "R", "Z"]);
    expect(ids({ onBoardOfProject: pid })).toEqual(["A", "B"]);
    expect(ids({ onBoardOfProject: other })).toEqual(["A", "Z"]);
    expect(ids({ onBoardOfProject: "khong-co" })).toEqual([]);
    db.raw.prepare("UPDATE tracked_project SET removed_at = ? WHERE id = ?").run("2026-12-01T00:00:00.000Z", other);
    expect(ids({ onBoardOfProject: other })).toEqual([]);
  });

  it("010 listTitles chia lô: 1200 id trả đủ 1200 title, [] khi rỗng", () => {
    const n = 1200;
    const idsAll = Array.from({ length: n }, (_, i) => `I${i}`);
    for (const id of idsAll) {
      repo.saveIssue(issue({ id, contentsLoaded: true }));
      repo.upsertContents(id, [content(`title:${id}`, `t${id}`, "title")]);
    }
    expect(repo.listTitles(idsAll)).toHaveLength(n);
    expect(new Set(repo.listTitles(idsAll).map((t) => t.issueId)).size).toBe(n);
    expect(repo.listTitles([])).toEqual([]);
  });

  it("content giữ text nguyên văn từng byte (CRLF, emoji, rỗng) và upsert theo id", () => {
    repo.saveIssue(issue({ contentsLoaded: true }));
    const text = "コード\r\n```js\r\nx\r\n```  @a 😀 ";
    repo.upsertContents("A", [content("title:A", "題名", "title"), content("body:A", "", "body"), content("comment:c1", text)]);
    repo.upsertContents("A", [content("comment:c1", text + " ")]);
    const rows = repo.listContents("A");
    expect(rows.map((r) => r.id)).toEqual(["title:A", "body:A", "comment:c1"]);
    expect(rows[1]?.text).toBe("");
    expect(rows[2]?.text).toBe(text + " ");
    expect(rows[2]?.hash).toBe(contentHash(text + " "));
    expect(rows[0]).toMatchObject({ ghId: null, ghCreatedAt: null, issueId: "A" });
  });

  it("listTitles: chỉ title của các issue được hỏi, một lần, bỏ issue không có title, danh sách rỗng", () => {
    repo.saveIssue(issue({ id: "A", contentsLoaded: true }));
    repo.saveIssue(issue({ id: "B", contentsLoaded: true }));
    repo.saveIssue(issue({ id: "C", contentsLoaded: true }));
    repo.upsertContents("A", [content("title:A", "題名A", "title"), content("body:A", "本文", "body"), content("comment:c1", "x")]);
    repo.upsertContents("B", [content("title:B", "題名B", "title")]);
    repo.upsertContents("C", [content("body:C", "本文", "body")]);
    expect(repo.listTitles(["A", "C", "none"]).map((t) => [t.issueId, t.id, t.text])).toEqual([["A", "title:A", "題名A"]]);
    expect(repo.listTitles(["B", "A"]).map((t) => t.id).sort()).toEqual(["title:A", "title:B"]);
    expect(repo.listTitles([])).toEqual([]);
  });

  it("khoá ngoại: issue của project lạ, content của issue lạ bị từ chối", () => {
    expect(() => repo.saveIssue(issue({ projectId: "none" }))).toThrow();
    expect(() => repo.upsertContents("none", [content("comment:c", "x")])).toThrow();
  });

  it("lastSeen = mốc lớn nhất theo thời điểm (không theo chuỗi), null khi chưa có issue", () => {
    expect(repo.lastSeen(pid)).toBeNull();
    repo.saveIssue(issue({ id: "A", ghUpdatedAt: "2026-11-20T10:00:00Z" }));
    repo.saveIssue(issue({ id: "B", ghUpdatedAt: "2026-11-20T19:30:00+09:00" })); // = 10:30Z, chuỗi nhỏ hơn "…T10:00" ở ký tự đầu? không, lớn hơn; kiểm bằng thời điểm
    repo.saveIssue(issue({ id: "C", ghUpdatedAt: "2026-11-20T09:00:00Z" }));
    for (const id of ["A", "B", "C"]) repo.saveProjectIssue({ projectId: pid, issueId: id, closed: false, onBoard: true });
    expect(repo.lastSeen(pid)).toBe("2026-11-20T19:30:00+09:00");
  });

  it("clearAllTables tự gồm bảng Tracking", () => {
    repo.saveIssue(issue({ contentsLoaded: true }));
    repo.upsertContents("A", [content("comment:c1", "x")]);
    clearAllTables(db);
    for (const t of ["tracked_project", "issue", "content"]) {
      expect((db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
    }
    expect(db.schemaVersion()).toBe(loadMigrations().length);
  });
});

describe("migration 0008 + read state (006b)", () => {
  const T1 = "2026-12-01T03:00:00.000Z";
  const T2 = "2026-12-01T04:00:00.000Z";
  const T3 = "2026-12-01T05:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
  });

  it("AC-A6: dữ liệu có sẵn khi nâng cấp từ schema 0007 đều đã đọc", () => {
    const old = openDatabase(":memory:");
    runMigrations(old, loadMigrations().filter((m) => m.number <= 7));
    old.raw.exec(`INSERT INTO tracked_project (id, owner, owner_type, number) VALUES ('${pid}', 'fake', 'org', 1)`);
    for (const id of ["A", "B", "C"]) {
      old.raw.exec(
        `INSERT INTO issue (id, project_id, gh_updated_at, closed, contents_loaded, repo, number, url) VALUES ('${id}', '${pid}', '2026-11-20T10:00:00Z', 0, 1, 'o/r', 1, 'u')`,
      );
    }
    expect(runMigrations(old, loadMigrations())).toContain(8);
    const upgraded = new SqliteTrackingRepository(old);
    expect(upgraded.listUnread("user:1")).toEqual([]);
    for (const id of ["A", "B", "C"]) expect(upgraded.getReadState("user:1", id)).toEqual({ unreadSince: null, lastTranslatedAt: null, assignedAt: null });
  });

  it("103: lastTranslatedAt chung, dấu đọc + mốc đọc theo người xem; saveIssue không ghi đè lastTranslatedAt", () => {
    repo.saveIssue(issue({ id: "A", contentsLoaded: true, repo: "o/r", number: 1 }));
    expect(repo.getLastTranslatedAt("A")).toBeNull();
    expect(repo.getLastTranslatedAt("zzz")).toBeUndefined();
    expect(repo.getReadState("user:1", "A")).toEqual({ unreadSince: null, lastTranslatedAt: null, assignedAt: null });
    expect(repo.getReadState("user:1", "zzz")).toBeUndefined();
    repo.setLastTranslatedAt("A", T1);
    repo.setLastTranslatedAt("zzz", T1); // không ném, không tạo hàng
    repo.saveIssue(issue({ id: "A", ghUpdatedAt: "2026-11-21T10:00:00Z", contentsLoaded: true, repo: "o/r", number: 1 }));
    expect(repo.getLastTranslatedAt("A")).toBe(T1);
    expect(repo.getReadState("user:1", "A")).toEqual({ unreadSince: T1, lastTranslatedAt: T1, assignedAt: null });
    expect(repo.listReadStates("user:1", ["A", "zzz"])).toEqual(new Map([["A", { unreadSince: T1, lastTranslatedAt: T1, assignedAt: null }]]));
    expect(repo.listReadStates("user:1", [])).toEqual(new Map());

    expect(repo.getReadMark("user:1", "A")).toEqual({ readUpTo: null, unreadSince: null, assignedAt: null });
    repo.saveReadMark("user:1", "A", { readUpTo: T1, unreadSince: null, assignedAt: null });
    expect(repo.getReadMark("user:1", "A")).toEqual({ readUpTo: T1, unreadSince: null, assignedAt: null });
    expect(repo.getReadState("user:1", "A")?.unreadSince).toBeNull();
    expect(repo.getReadState("user:2", "A")?.unreadSince).toBe(T1);
    repo.saveReadMark("user:1", "A", { readUpTo: T1, unreadSince: T2, assignedAt: null });
    expect(repo.getReadMark("user:1", "A")).toEqual({ readUpTo: T1, unreadSince: T2, assignedAt: null });
    expect(() => repo.saveReadMark("user:1", "zzz", { readUpTo: null, unreadSince: T1, assignedAt: null })).toThrow();

    expect(repo.getReadStart("user:2")).toBeNull();
    expect(repo.startReadIfAbsent("user:2", T2)).toBe(true);
    expect(repo.startReadIfAbsent("user:2", T3)).toBe(false);
    expect(repo.getReadStart("user:2")).toBe(T2);
    expect(repo.getReadState("user:2", "A")?.unreadSince).toBeNull();
    expect(db.raw.prepare("SELECT unread_since FROM issue WHERE id = 'A'").get()).toEqual({ unread_since: null });
  });

  it("103 listUnread(viewer): mới nhất trước theo coalesce(lastTranslatedAt, unreadSince); countUnreadByProject chỉ on_board", () => {
    for (const id of ["A", "B", "C", "D"]) repo.saveIssue(issue({ id, contentsLoaded: true, repo: "o/r", number: 1 }));
    repo.setLastTranslatedAt("A", T1);
    repo.setLastTranslatedAt("B", T3);
    repo.saveReadMark("user:1", "C", { readUpTo: null, unreadSince: T2, assignedAt: null });
    repo.setLastTranslatedAt("D", T2);
    repo.saveReadMark("user:1", "D", { readUpTo: T2, unreadSince: null, assignedAt: null });
    expect(repo.listUnread("user:1").map((r) => r.issue.id)).toEqual(["B", "C", "A"]);
    expect(repo.listUnread("user:1")[0]?.readState).toEqual({ unreadSince: T3, lastTranslatedAt: T3, assignedAt: null });
    expect(repo.listUnread("user:2").map((r) => r.issue.id)).toEqual(["B", "D", "A"]);
    repo.startReadIfAbsent("user:3", T2);
    expect(repo.listUnread("user:3").map((r) => r.issue.id)).toEqual(["B"]);

    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: pid, issueId: "B", closed: false, onBoard: false });
    repo.saveProjectIssue({ projectId: pid, issueId: "C", closed: false, onBoard: true });
    expect(repo.countUnreadByProject("user:1")).toEqual(new Map([[pid, 2]]));
    expect(repo.countUnreadByProject("user:3")).toEqual(new Map());
  });

  describe("013a: project nhiều, project_issue", () => {
    const cfg = { statusField: "Status", closedStatuses: ["Done"], source: "config" as const };
    const ref2 = { id: "org:fake/2", owner: "fake", ownerType: "org" as const, number: 2 };

    it("insertProject: seq = max + 1 (kể cả hàng đã bỏ), listProjects chỉ hàng đang theo dõi theo seq", () => {
      const p2 = repo.insertProject({ ...ref2, ...cfg, addedBy: null });
      expect(p2).toMatchObject({ seq: 2, statusField: "Status", closedStatuses: ["Done"], source: "config", baselinedAt: null, removedAt: null });
      repo.removeProject(p2.id, "2026-12-01T00:00:00.000Z");
      const p3 = repo.insertProject({ ...ref2, id: "org:fake/3", number: 3, ...cfg, addedBy: null });
      expect(p3.seq).toBe(3);
      expect(repo.listProjects().map((p) => p.seq)).toEqual([1, 3]);
      expect(repo.listAllProjects().map((p) => p.seq)).toEqual([1, 2, 3]);
      expect(repo.getProject(p2.id)?.removedAt).toBe("2026-12-01T00:00:00.000Z");
    });

    it("reactivateProject: bỏ removedAt, xoá mốc, giữ seq và lastPolledAt; updateProjectConfig giữ mốc", () => {
      repo.markBaselined(pid, "2026-01-01T00:00:00.000Z");
      repo.markPolled(pid, "2026-01-02T00:00:00.000Z");
      repo.updateProjectConfig(pid, cfg);
      expect(repo.getProject(pid)).toMatchObject({ closedStatuses: ["Done"], baselinedAt: "2026-01-01T00:00:00.000Z" });
      repo.removeProject(pid, "2026-02-01T00:00:00.000Z");
      repo.reactivateProject(pid, { ...cfg, closedStatuses: [] });
      expect(repo.getProject(pid)).toMatchObject({ removedAt: null, baselinedAt: null, lastPolledAt: "2026-01-02T00:00:00.000Z", seq: 1, closedStatuses: [] });
    });

    it("118: insertProject ghi addedBy; reactivateProject có addedBy thì ghi đè, vắng thì giữ", () => {
      const by7 = { userId: 7, at: "2026-12-16T05:00:00.000Z" };
      expect(repo.insertProject({ ...ref2, ...cfg, source: "app", addedBy: by7 }).addedBy).toEqual(by7);
      repo.removeProject(ref2.id, "2026-12-16T06:00:00.000Z");
      repo.reactivateProject(ref2.id, cfg);
      expect(repo.getProject(ref2.id)?.addedBy).toEqual(by7);
      repo.removeProject(ref2.id, "2026-12-16T07:00:00.000Z");
      const by8 = { userId: 8, at: "2026-12-16T08:00:00.000Z" };
      repo.reactivateProject(ref2.id, { ...cfg, addedBy: by8 });
      expect(repo.getProject(ref2.id)?.addedBy).toEqual(by8);
      expect(repo.getProject(pid)?.addedBy).toBeNull();
    });

    it("recordProjectPoll ghi và đọc lại (có/không reason)", () => {
      repo.recordProjectPoll(pid, { finishedAt: "2026-12-01T03:00:00.000Z", status: "FAIL", reason: "github:network" });
      expect(repo.getProject(pid)?.lastPoll).toEqual({ finishedAt: "2026-12-01T03:00:00.000Z", status: "FAIL", reason: "github:network" });
      repo.recordProjectPoll(pid, { finishedAt: "2026-12-01T03:05:00.000Z", status: "OK" });
      expect(repo.getProject(pid)?.lastPoll).toEqual({ finishedAt: "2026-12-01T03:05:00.000Z", status: "OK" });
    });

    it("saveIssue không bao giờ đổi project gốc", () => {
      repo.insertProject({ ...ref2, ...cfg, addedBy: null });
      repo.saveIssue(issue({ id: "A", projectId: pid }));
      repo.saveIssue(issue({ id: "A", projectId: ref2.id, ghUpdatedAt: "2026-11-21T00:00:00Z" }));
      expect(repo.getIssue("A")).toMatchObject({ projectId: pid, ghUpdatedAt: "2026-11-21T00:00:00Z" });
    });

    it("getIssues theo lô, listBoardsOf kèm trạng thái project, setOnBoard, setIssueClosed", () => {
      repo.insertProject({ ...ref2, ...cfg, addedBy: null });
      repo.markBaselined(ref2.id, "2026-12-01T00:00:00.000Z");
      repo.saveIssue(issue({ id: "A" }));
      repo.saveIssue(issue({ id: "B" }));
      repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
      repo.saveProjectIssue({ projectId: ref2.id, issueId: "A", closed: true, onBoard: true });
      repo.saveProjectIssue({ projectId: ref2.id, issueId: "B", closed: false, onBoard: true });
      expect([...repo.getIssues(["A", "B", "zzz"]).keys()].sort()).toEqual(["A", "B"]);
      expect(repo.getIssues([]).size).toBe(0);
      expect(repo.listBoardsOf(["A"])).toEqual([
        { projectId: pid, issueId: "A", closed: false, onBoard: true, status: null, projectActive: true, projectScanned: true, projectBaselined: false },
        { projectId: ref2.id, issueId: "A", closed: true, onBoard: true, status: null, projectActive: true, projectScanned: true, projectBaselined: true },
      ]);
      repo.removeProject(ref2.id, "2026-12-02T00:00:00.000Z");
      expect(repo.listBoardsOf(["B"])[0]).toMatchObject({ projectActive: false, projectScanned: false });
      repo.setOnBoard(ref2.id, ["B"]);
      expect(repo.listBoardsOf(["A", "B"]).filter((b) => b.projectId === ref2.id).map((b) => [b.issueId, b.onBoard])).toEqual([["A", false], ["B", true]]);
      repo.setIssueClosed("A", true, "2026-12-03T00:00:00.000Z");
      expect(repo.getIssue("A")?.closed).toBe(true);
    });

    it("229 đóng từ lúc: giữ mốc đầu tiên khi còn đóng, mở lại thì xoá, đóng lần nữa lấy mốc mới", () => {
      const [t1, t2, t3] = ["2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-03T00:00:00.000Z"] as const;
      repo.saveIssue(issue({ id: "A" }));
      expect(repo.getIssue("A")).not.toHaveProperty("closedSince");
      repo.setIssueClosed("A", true, t1);
      repo.setIssueClosed("A", true, t2);
      expect(repo.getIssue("A")).toMatchObject({ closed: true, closedSince: t1 });
      // Tải lại nội dung hay tiến mốc của issue đang đóng: không đụng "Đóng từ lúc", kể cả khi bên gọi đưa giá trị khác.
      repo.saveIssue({ ...issue({ id: "A", closed: true }), closedSince: t2 });
      expect(repo.getIssue("A")?.closedSince).toBe(t1);
      repo.setIssueClosed("A", false, t2);
      expect(repo.getIssue("A")).not.toHaveProperty("closedSince");
      repo.setIssueClosed("A", true, t3);
      expect(repo.getIssue("A")?.closedSince).toBe(t3);
      // `refresh` ghi issue mở lại bằng `saveIssue`.
      repo.saveIssue(issue({ id: "A", closed: false }));
      expect(repo.getIssue("A")).not.toHaveProperty("closedSince");
    });

    it("229 startClosedSince: chỉ đặt cho issue đang đóng chưa có mốc; chạy lại không đổi gì", () => {
      const [t1, t2, t3] = ["2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-03T00:00:00.000Z"] as const;
      repo.saveIssue(issue({ id: "OLD", closed: true }));
      repo.saveIssue(issue({ id: "OPEN" }));
      repo.saveIssue(issue({ id: "KNOWN" }));
      repo.setIssueClosed("KNOWN", true, t1);
      expect(repo.startClosedSince(t2)).toBe(1);
      expect(repo.startClosedSince(t3)).toBe(0);
      expect(["OLD", "OPEN", "KNOWN"].map((id) => repo.getIssue(id)?.closedSince)).toEqual([t2, undefined, t1]);
    });
  });
});

describe("023 issue_card + listOnBoard", () => {
  let db: Database;
  let repo: SqliteTrackingRepository;
  const p2 = { id: "user:x/2", owner: "x", ownerType: "user" as const, number: 2 };
  const card = (issueId: string, over = {}) => ({ issueId, repo: "acme/web", number: 5, url: "https://h/5", title: "題", ghUpdatedAt: "2026-12-01T01:00:00Z", ...over });
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
    repo.ensureProject(p2);
  });

  it("saveIssueCard chèn/ghi đè, listIssueCards theo lô, không đụng hàng issue", () => {
    repo.saveIssue(issue({ id: "E" }));
    const before = repo.getIssue("E");
    repo.saveIssueCard(card("E"));
    expect(repo.listIssueCards(["E", "zz"])).toEqual(new Map([["E", card("E")]]));
    repo.saveIssueCard(card("E", { title: "新" }));
    expect(repo.listIssueCards(["E"]).get("E")?.title).toBe("新");
    expect(repo.getIssue("E")).toEqual(before);
    expect(repo.listIssueCards([])).toEqual(new Map());
  });

  it("listOnBoard: chỉ on_board = 1, đóng theo board này, kèm thẻ; project đã bỏ hoặc lạ → rỗng", () => {
    for (const id of ["A", "B", "C", "R"]) repo.saveIssue(issue({ id }));
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: pid, issueId: "B", closed: true, onBoard: true });
    repo.saveProjectIssue({ projectId: pid, issueId: "R", closed: false, onBoard: false });
    repo.saveProjectIssue({ projectId: p2.id, issueId: "B", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: p2.id, issueId: "C", closed: false, onBoard: true });
    repo.saveIssueCard(card("B"));
    const rows = repo.listOnBoard(pid);
    expect(rows.map((r) => [r.issue.id, r.closedOnBoard, r.card?.issueId ?? null])).toEqual([["A", false, null], ["B", true, "B"]]);
    expect(repo.listOnBoard(p2.id).map((r) => [r.issue.id, r.closedOnBoard])).toEqual([["B", false], ["C", false]]);
    repo.removeProject(p2.id, "2026-12-01T00:00:00Z");
    expect(repo.listOnBoard(p2.id)).toEqual([]);
    expect(repo.listOnBoard("khong-co")).toEqual([]);
  });

  it("134 AC-5 listOnBoard trả Status của board này và tập assignee quan sát (vắng → null)", () => {
    for (const id of ["A", "B"]) repo.saveIssue(issue({ id }));
    repo.saveProjectIssue({ projectId: pid, issueId: "A", closed: false, onBoard: true, status: "Todo" });
    repo.saveProjectIssue({ projectId: pid, issueId: "B", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: p2.id, issueId: "A", closed: false, onBoard: true, status: "Ready" });
    repo.saveAssigneeSet("A", { logins: ["alice"], total: 1 }, "2026-12-01T00:00:00Z");
    expect(repo.listOnBoard(pid).map((r) => [r.issue.id, r.status, r.assigneeSet])).toEqual([
      ["A", "Todo", { logins: ["alice"], total: 1 }],
      ["B", null, null],
    ]);
    expect(repo.listOnBoard(p2.id).map((r) => [r.issue.id, r.status])).toEqual([["A", "Ready"]]);
  });

  it("134 AC-4 Status có thể nhận theo người xem và project: lưu, ghi đè, rỗng xoá hàng", () => {
    const at = "2026-12-01T00:00:00Z";
    expect(repo.getClaimableStatuses("user:1", pid)).toEqual([]);
    repo.saveClaimableStatuses("user:1", pid, ["Todo", "Review"], at);
    repo.saveClaimableStatuses("user:2", pid, ["Doing"], at);
    repo.saveClaimableStatuses("user:1", p2.id, ["Ready"], at);
    expect(repo.getClaimableStatuses("user:1", pid)).toEqual(["Todo", "Review"]);
    expect(repo.getClaimableStatuses("user:2", pid)).toEqual(["Doing"]);
    expect(repo.getClaimableStatuses("user:1", p2.id)).toEqual(["Ready"]);
    repo.saveClaimableStatuses("user:1", pid, ["Review"], "2026-12-01T01:00:00Z");
    expect(repo.getClaimableStatuses("user:1", pid)).toEqual(["Review"]);
    repo.saveClaimableStatuses("user:1", pid, [], at);
    expect(repo.getClaimableStatuses("user:1", pid)).toEqual([]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM claimable_status").get()).toEqual({ n: 2 });
    expect(() => repo.saveClaimableStatuses("user:1", "khong-co", ["Todo"], at)).toThrow();
  });

  it("135 AC-7 tập label: chưa quan sát → vắng; lưu, ghi đè; listOnBoard trả tên label (vắng → null)", () => {
    const at = "2026-12-01T00:00:00Z";
    for (const id of ["A", "B"]) repo.saveIssue(issue({ id }));
    for (const id of ["A", "B"]) repo.saveProjectIssue({ projectId: pid, issueId: id, closed: false, onBoard: true });
    expect(repo.getLabelSets(["A", "B"])).toEqual(new Map());
    repo.saveLabelSet("A", { names: ["bug", "ui"], total: 2 }, at);
    repo.saveLabelSet("B", { names: [], total: 0 }, at);
    repo.saveLabelSet("B", { names: ["backend"], total: 1 }, "2026-12-01T01:00:00Z");
    expect(repo.getLabelSets(["A", "B", "C"])).toEqual(
      new Map([
        ["A", { names: ["bug", "ui"], total: 2 }],
        ["B", { names: ["backend"], total: 1 }],
      ]),
    );
    repo.saveIssue(issue({ id: "C" }));
    repo.saveProjectIssue({ projectId: pid, issueId: "C", closed: false, onBoard: true });
    expect(repo.listOnBoard(pid).map((r) => [r.issue.id, r.labels])).toEqual([
      ["A", ["bug", "ui"]],
      ["B", ["backend"]],
      ["C", null],
    ]);
    expect(() => repo.saveLabelSet("KHONG_CO", { names: [], total: 0 }, at)).toThrow();
  });

  it("135 AC-3 bộ lọc đã lưu theo người xem và project: lưu, ghi đè, null xoá hàng", () => {
    const at = "2026-12-01T00:00:00Z";
    const f = { state: "all" as const, statuses: ["Todo"], labels: ["bug"], unassigned: true, claimable: false };
    expect(repo.getBacklogFilter("user:1", pid)).toBeNull();
    repo.saveBacklogFilter("user:1", pid, f, at);
    repo.saveBacklogFilter("user:2", pid, { ...f, labels: [] }, at);
    repo.saveBacklogFilter("user:1", p2.id, { ...f, claimable: true }, at);
    expect(repo.getBacklogFilter("user:1", pid)).toEqual(f);
    expect(repo.getBacklogFilter("user:2", pid)).toEqual({ ...f, labels: [] });
    expect(repo.getBacklogFilter("user:1", p2.id)).toEqual({ ...f, claimable: true });
    repo.saveBacklogFilter("user:1", pid, { ...f, state: "closed" }, "2026-12-01T01:00:00Z");
    expect(repo.getBacklogFilter("user:1", pid)).toEqual({ ...f, state: "closed" });
    repo.saveBacklogFilter("user:1", pid, null, at);
    expect(repo.getBacklogFilter("user:1", pid)).toBeNull();
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM backlog_filter").get()).toEqual({ n: 2 });
    expect(() => repo.saveBacklogFilter("user:1", "khong-co", f, at)).toThrow();
  });
});


describe("048 AC-2 viewing_project", () => {
  const P1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  const P2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
  const row = (db: Database, viewer: string) => db.raw.prepare("SELECT * FROM viewing_project WHERE viewer_id = ?").get(viewer);
  const setup = (db: Database) => {
    const repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    repo.ensureProject({ id: P2, owner: "fake", ownerType: "org", number: 2 });
    return repo;
  };

  it("lưu, ghi đè một hàng, tách theo người xem, FK", () => {
    const db = openAppStorage({ path: ":memory:" });
    const repo = setup(db);
    expect(repo.getViewingProject("local")).toBeNull();
    repo.saveViewingProject("local", P2, "2026-12-01T00:00:00.000Z");
    expect(repo.getViewingProject("local")).toBe(P2);
    repo.saveViewingProject("local", P1, "2026-12-02T00:00:00.000Z");
    expect(repo.getViewingProject("local")).toBe(P1);
    expect(row(db, "local")).toMatchObject({ project_id: P1, selected_at: "2026-12-02T00:00:00.000Z" });
    expect(repo.getViewingProject("u-khac")).toBeNull();
    repo.saveViewingProject("u-khac", P2, "2026-12-03T00:00:00.000Z");
    expect(repo.getViewingProject("local")).toBe(P1);
    expect(() => repo.saveViewingProject("x", "org:fake/99", "2026-12-03T00:00:00.000Z")).toThrow();
    expect(row(db, "x")).toBeUndefined();
    expect(db.raw.prepare("SELECT count(*) n FROM viewing_project").get()).toEqual({ n: 2 });
  });

  it("clearAllTables xoá bảng viewing_project", () => {
    const db = openAppStorage({ path: ":memory:" });
    setup(db).saveViewingProject("local", P1, "2026-12-01T00:00:00.000Z");
    clearAllTables(db);
    expect(db.raw.prepare("SELECT count(*) n FROM viewing_project").get()).toEqual({ n: 0 });
  });

  it("còn sau khi đóng và mở lại file DB", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "viewing-project-"));
    try {
      const file = path.join(dir, "app.db");
      const first = openAppStorage({ path: file });
      setup(first).saveViewingProject("local", P2, "2026-12-01T00:00:00.000Z");
      first.close();
      const second = openAppStorage({ path: file });
      try {
        expect(new SqliteTrackingRepository(second).getViewingProject("local")).toBe(P2);
      } finally {
        second.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("105 SqliteTrackingRepository: tập assignee, dấu vừa được assign, siêu dữ liệu content", () => {
  const A1 = "2026-12-01T03:00:00.000Z";
  const A2 = "2026-12-01T04:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
    for (const id of ["A", "B"]) repo.saveIssue(issue({ id, contentsLoaded: true, repo: "o/r", number: 1 }));
  });

  it("saveAssigneeSet / getAssigneeSets: vắng hàng = chưa quan sát; ghi đè; cần issue có thật; không đụng issue.assignees", () => {
    expect(repo.getAssigneeSets(["A", "B"])).toEqual(new Map());
    repo.saveAssigneeSet("A", { logins: ["Fake-User"], total: 1 }, A1);
    repo.saveAssigneeSet("A", { logins: ["Fake-User", "dn-github"], total: 2 }, A2);
    expect(repo.getAssigneeSets(["A", "B"])).toEqual(new Map([["A", { logins: ["Fake-User", "dn-github"], total: 2 }]]));
    expect(db.raw.prepare("SELECT observed_at FROM issue_assignee_set").get()).toEqual({ observed_at: A2 });
    expect(repo.getIssue("A")?.assignees).toBeNull();
    expect(() => repo.saveAssigneeSet("KHONG_CO", { logins: [], total: 0 }, A1)).toThrow();
  });

  it("dấu đọc gồm assignedAt; listUnread có ứng viên chỉ có assignedAt (issue chưa từng dịch), unreadAt = assignedAt", () => {
    repo.saveReadMark("user:1", "A", { readUpTo: null, unreadSince: null, assignedAt: A2 });
    expect(repo.getReadMark("user:1", "A")).toEqual({ readUpTo: null, unreadSince: null, assignedAt: A2 });
    expect(repo.getReadState("user:1", "A")).toEqual({ unreadSince: A2, lastTranslatedAt: null, assignedAt: A2 });
    expect(repo.listUnread("user:1").map((u) => u.issue.id)).toEqual(["A"]);
    expect(repo.listUnread("user:2")).toEqual([]);
    repo.setLastTranslatedAt("B", A1);
    expect(repo.listUnread("user:1").map((u) => u.issue.id)).toEqual(["A", "B"]);
  });

  it("listRelevanceContents chỉ đọc siêu dữ liệu (không text); content chưa lập chỉ mục coi như không mention; toContent tính bù", () => {
    db.raw
      .prepare("INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at) VALUES ('comment:x', 'B', 'comment', 'x', 'Fake-User', '@dn-github', 'h', ?, ?)")
      .run(A1, A1);
    const got = repo.listRelevanceContents(["A", "B"]);
    expect([...got.keys()]).toEqual(["B"]);
    expect(got.get("B")).toEqual([{ kind: "comment", author: "Fake-User", mentions: [], ghCreatedAt: A1, ghUpdatedAt: A1 }]);
    expect(Object.keys(got.get("B")![0]!)).not.toContain("text");
    expect(repo.listContents("B")[0]?.mentions).toEqual(["dn-github"]);
    expect(repo.listContentsWithoutMentions(10)).toEqual([{ id: "comment:x", kind: "comment", text: "@dn-github" }]);
    repo.setContentMentions("comment:x", ["dn-github"]);
    expect(repo.listContentsWithoutMentions(10)).toEqual([]);
    expect(repo.listRelevanceContents(["B"]).get("B")?.[0]?.mentions).toEqual(["dn-github"]);
  });
});

describe("106 AC-3 SqliteTrackingRepository: bản ghi Quan tâm tay", () => {
  const T2 = "2026-12-01T03:00:00.000Z";
  const T3 = "2026-12-01T04:00:00.000Z";
  let repo: SqliteTrackingRepository;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
    for (const id of ["I1", "I2"]) repo.saveIssue(issue({ id, contentsLoaded: true }));
  });

  it("ghi đè (bản ghi mới nhất là duy nhất); vắng = chưa bấm; theo người xem", () => {
    expect(repo.getManualInterests("user:1", ["I1", "I2"])).toEqual(new Map());
    repo.saveManualInterest("user:1", "I1", { state: "on", at: T2 });
    repo.saveManualInterest("user:1", "I1", { state: "off", at: T3 });
    expect(repo.getManualInterests("user:1", ["I1", "I2"])).toEqual(new Map([["I1", { state: "off", at: T3 }]]));
    expect(repo.getManualInterests("user:2", ["I1"])).toEqual(new Map());
    expect(repo.getManualInterests("user:1", [])).toEqual(new Map());
  });

  it("cần issue có thật; không đụng dấu đọc, listening", () => {
    expect(() => repo.saveManualInterest("user:1", "KHONG_CO", { state: "on", at: T2 })).toThrow();
    repo.saveManualInterest("user:1", "I1", { state: "on", at: T2 });
    expect(repo.getReadMark("user:1", "I1")).toEqual(repo.getReadMark("user:1", "I2"));
    expect(repo.getIssue("I1")).toEqual(repo.getIssue("I2") && { ...repo.getIssue("I2")!, id: "I1" });
  });
});

describe("111 AC-2 SqliteTrackingRepository: ghim ở Inbox", () => {
  const T1 = "2026-12-01T03:00:00.000Z";
  const T2 = "2026-12-01T04:00:00.000Z";
  let repo: SqliteTrackingRepository;
  beforeEach(() => {
    const db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: pid, ...ref });
    for (const id of ["X1", "X2"]) repo.saveIssue(issue({ id, contentsLoaded: true }));
  });

  it("ghim mới trả true, ghim lặp trả false và giữ pinnedAt cũ; theo người xem; bỏ ghim idempotent", () => {
    expect(repo.getInboxPins("user:1", ["X1", "X2"])).toEqual(new Map());
    expect(repo.saveInboxPin("user:1", "X1", T1)).toBe(true);
    expect(repo.saveInboxPin("user:1", "X1", T2)).toBe(false);
    expect(repo.getInboxPins("user:1", ["X1"])).toEqual(new Map([["X1", T1]]));
    expect(repo.getInboxPins("user:2", ["X1"])).toEqual(new Map());
    expect(repo.getInboxPins("user:1", [])).toEqual(new Map());
    repo.deleteInboxPin("user:1", "X1");
    expect(repo.getInboxPins("user:1", ["X1"])).toEqual(new Map());
    expect(() => repo.deleteInboxPin("user:1", "X1")).not.toThrow();
    expect(() => repo.deleteInboxPin("user:1", "KHONG_CO")).not.toThrow();
  });

  it("cần issue có thật; không đụng bản ghi Quan tâm, dấu đọc, listening", () => {
    expect(() => repo.saveInboxPin("user:1", "KHONG_CO", T1)).toThrow();
    repo.saveInboxPin("user:1", "X1", T1);
    expect(repo.getManualInterests("user:1", ["X1"])).toEqual(new Map());
    expect(repo.getReadMark("user:1", "X1")).toEqual(repo.getReadMark("user:1", "X2"));
    expect(repo.getIssue("X1")).toEqual({ ...repo.getIssue("X2")!, id: "X1" });
  });

  it("getInboxPins với 600 id: đủ mọi ghim (chia lô, không vượt giới hạn tham số)", () => {
    const ids = Array.from({ length: 600 }, (_, i) => `P${i + 1}`);
    for (const id of ids) repo.saveIssue(issue({ id, contentsLoaded: true }));
    for (const id of ids) repo.saveInboxPin("user:1", id, T1);
    const got = repo.getInboxPins("user:1", ids);
    expect(got.size).toBe(600);
    expect(got.get("P600")).toBe(T1);
  });
});

describe("120a AC-10 SqliteTrackingRepository: gỡ board (lưu trữ)", () => {
  const P1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  const P2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
  const T = "2026-12-16T05:00:00.000Z";
  const TRACKING_TABLES = ["content", "issue_card", "issue_read_mark", "issue_assignee_set", "issue_label_set", "issue_interest", "issue_inbox_pin", "project_issue"] as const;
  let db: Database;
  let repo: SqliteTrackingRepository;
  const count = (table: string, issueId: string) =>
    (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "issue" ? "id" : "issue_id"} = ?`).get(issueId) as { n: number }).n;
  const seedIssue = (id: string, projects: readonly string[]) => {
    repo.saveIssue(issue({ id, projectId: projects[0]!, contentsLoaded: true }));
    for (const p of projects) repo.saveProjectIssue({ projectId: p, issueId: id, closed: false, onBoard: true });
    repo.upsertContents(id, [content(`title:${id}`, "タイトル", "title"), content(`comment:${id}`, "本文")]);
    repo.saveIssueCard({ issueId: id, repo: "o/r", number: 1, url: "https://x/1", title: "t", ghUpdatedAt: T });
    repo.saveReadMark("user:1", id, { readUpTo: T, unreadSince: null, assignedAt: null });
    repo.saveAssigneeSet(id, { logins: ["a"], total: 1 }, T);
    repo.saveLabelSet(id, { names: ["bug"], total: 1 }, T);
    repo.saveManualInterest("user:1", id, { state: "on", at: T });
    repo.saveInboxPin("user:1", id, T);
  };

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    repo.insertProject({
      id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: 7, at: T },
    });
  });

  it("purgeIssues xoá hàng của issue ở chín bảng Tracking (thứ tự FK), không đụng issue khác; id lạ bỏ qua", () => {
    seedIssue("I_ONLY", [P2]);
    seedIssue("I_BOTH", [P1, P2]);
    repo.purgeIssues(["I_ONLY", "KHONG_CO"]);
    for (const table of [...TRACKING_TABLES, "issue"]) {
      expect(count(table, "I_ONLY"), table).toBe(0);
      expect(count(table, "I_BOTH"), table).toBeGreaterThan(0);
    }
    expect(() => repo.purgeIssues([])).not.toThrow();
  });

  it("purgeIssues chia lô: 1200 issue xoá hết", () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `Q${i + 1}`);
    for (const id of ids) {
      repo.saveIssue(issue({ id, projectId: P2 }));
      repo.saveProjectIssue({ projectId: P2, issueId: id, closed: false, onBoard: true });
    }
    repo.purgeIssues(ids);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM issue").get()).toEqual({ n: 0 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM project_issue").get()).toEqual({ n: 0 });
  });

  it("deleteProjectIssue chỉ xoá một hàng project_issue; không đụng issue và hàng của project khác", () => {
    seedIssue("I_BOTH", [P1, P2]);
    repo.deleteProjectIssue(P2, "I_BOTH");
    expect(repo.listBoardsOf(["I_BOTH"]).map((b) => b.projectId)).toEqual([P1]);
    expect(repo.getIssue("I_BOTH")).toBeDefined();
    expect(() => repo.deleteProjectIssue(P2, "I_BOTH")).not.toThrow();
  });

  it("deleteViewingProjectsOf xoá mọi lựa chọn trỏ tới project, giữ lựa chọn khác", () => {
    repo.saveViewingProject("user:7", P2, T);
    repo.saveViewingProject("user:8", P2, T);
    repo.saveViewingProject("user:9", P1, T);
    repo.deleteViewingProjectsOf(P2);
    expect(repo.getViewingProject("user:7")).toBeNull();
    expect(repo.getViewingProject("user:8")).toBeNull();
    expect(repo.getViewingProject("user:9")).toBe(P1);
  });

  it("markProjectRemoved: removed_at, baselined_at/last_polled_at/lastPoll NULL; seq, addedBy, title, source, CloseRule giữ; không còn trong listProjects", () => {
    repo.markBaselined(P2, T);
    repo.markPolled(P2, T);
    repo.recordProjectPoll(P2, { finishedAt: T, status: "FAIL", reason: "gh lỗi" });
    repo.setProjectTitle(P2, "Board 2");
    repo.markProjectRemoved(P2, "2026-12-16T06:00:00.000Z");
    expect(repo.getProject(P2)).toMatchObject({
      removedAt: "2026-12-16T06:00:00.000Z", baselinedAt: null, lastPolledAt: null, seq: 2, addedBy: { userId: 7, at: T }, title: "Board 2", source: "app",
      statusField: "Status", closedStatuses: ["Done"],
    });
    expect(repo.getProject(P2)?.lastPoll).toBeNull();
    expect(repo.listProjects().map((p) => p.id)).toEqual([P1]);
  });
});

describe("120b AC-9 SqliteTrackingRepository: setCloseRule", () => {
  const P1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  const P2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
  const T = "2026-12-16T05:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  const row = (id: string) => db.raw.prepare("SELECT * FROM tracked_project WHERE id = ?").get(id);

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    repo.insertProject({
      id: P2, owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: { userId: 7, at: T },
    });
    repo.markBaselined(P2, T);
  });

  it("chỉ ghi status_field và closed_statuses của hàng; mọi cột khác và hàng khác giữ nguyên", () => {
    const before = row(P2) as Record<string, unknown>;
    const other = row(P1);
    repo.setCloseRule(P2, { statusField: "ステータス", closedStatuses: ["Done", "完了"] });
    expect(row(P2)).toEqual({ ...before, status_field: "ステータス", closed_statuses: JSON.stringify(["Done", "完了"]) });
    expect(row(P1)).toEqual(other);
    expect(repo.getProject(P2)).toMatchObject({ statusField: "ステータス", closedStatuses: ["Done", "完了"], source: "app", baselinedAt: T, addedBy: { userId: 7, at: T } });
  });

  it("\"không dùng field\" lưu { Status, [] }", () => {
    repo.setCloseRule(P2, { statusField: "Status", closedStatuses: [] });
    expect(repo.getProject(P2)).toMatchObject({ statusField: "Status", closedStatuses: [] });
  });
});

describe("119 AC-8 SqliteTrackingRepository: cờ hạn chế + lịch sử tự cấp", () => {
  const P1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  const P2 = trackedProjectId({ owner: "fake", ownerType: "org", number: 2 });
  const P3 = trackedProjectId({ owner: "fake", ownerType: "org", number: 3 });
  const T = "2026-12-16T05:00:00.000Z";
  const cfg = { statusField: "Status", closedStatuses: [] as string[], source: "app" as const };
  let db: Database;
  let repo: SqliteTrackingRepository;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
  });

  it("ensureProject và insertProject không truyền cờ → không hạn chế; insertProject restricted true → hạn chế", () => {
    expect(repo.getProject(P1)?.restricted).toBe(false);
    expect(repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, ...cfg, addedBy: null }).restricted).toBe(false);
    expect(repo.insertProject({ id: P3, owner: "fake", ownerType: "org", number: 3, ...cfg, addedBy: { userId: 7, at: T }, restricted: true }).restricted).toBe(true);
    expect(repo.listProjects().map((p) => [p.id, p.restricted])).toEqual([[P1, false], [P2, false], [P3, true]]);
  });

  it("reactivateProject: có restricted thì ghi đè, vắng thì giữ", () => {
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, ...cfg, addedBy: null, restricted: true });
    repo.removeProject(P2, T);
    repo.reactivateProject(P2, cfg);
    expect(repo.getProject(P2)?.restricted).toBe(true);
    repo.removeProject(P2, T);
    repo.reactivateProject(P2, { ...cfg, restricted: false });
    expect(repo.getProject(P2)?.restricted).toBe(false);
    repo.removeProject(P2, T);
    repo.reactivateProject(P2, { ...cfg, restricted: true });
    expect(repo.getProject(P2)?.restricted).toBe(true);
  });

  it("setProjectRestricted chỉ ghi cột restricted của hàng; hàng khác giữ", () => {
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, ...cfg, addedBy: { userId: 7, at: T } });
    const row = (id: string) => db.raw.prepare("SELECT * FROM tracked_project WHERE id = ?").get(id) as Record<string, unknown>;
    const before = row(P2);
    const other = row(P1);
    repo.setProjectRestricted(P2, true);
    expect(row(P2)).toEqual({ ...before, restricted: 1 });
    expect(row(P1)).toEqual(other);
    repo.setProjectRestricted(P2, false);
    expect(repo.getProject(P2)?.restricted).toBe(false);
  });

  it("recordSelfGrant / listSelfGrants (theo at tăng dần, chỉ project hỏi) / deleteSelfGrantsOf (chỉ board đó)", () => {
    repo.insertProject({ id: P2, owner: "fake", ownerType: "org", number: 2, ...cfg, addedBy: null });
    repo.recordSelfGrant(P2, 8, "2026-12-16T07:00:00.000Z");
    repo.recordSelfGrant(P2, 7, "2026-12-16T06:00:00.000Z");
    repo.recordSelfGrant(P2, 7, "2026-12-16T08:00:00.000Z");
    repo.recordSelfGrant(P1, 9, "2026-12-16T06:30:00.000Z");
    expect(repo.listSelfGrants([P2])).toEqual(
      new Map([
        [P2, [
          { userId: 7, at: "2026-12-16T06:00:00.000Z" },
          { userId: 8, at: "2026-12-16T07:00:00.000Z" },
          { userId: 7, at: "2026-12-16T08:00:00.000Z" },
        ]],
      ]),
    );
    expect(repo.listSelfGrants([P1, P2, P3]).get(P1)).toEqual([{ userId: 9, at: "2026-12-16T06:30:00.000Z" }]);
    expect(repo.listSelfGrants([P3]).has(P3)).toBe(false);
    expect(repo.listSelfGrants([])).toEqual(new Map());
    repo.deleteSelfGrantsOf(P2);
    expect(repo.listSelfGrants([P1, P2])).toEqual(new Map([[P1, [{ userId: 9, at: "2026-12-16T06:30:00.000Z" }]]]));
    repo.deleteSelfGrantsOf(P3);
  });
});

describe("054a SqliteTrackingRepository: quan hệ cha/con + Status trên board", () => {
  const P1 = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
  const T = "2026-12-17T05:00:00.000Z";
  let db: Database;
  let repo: SqliteTrackingRepository;
  const ref = (nodeId: string, number: number, state: "OPEN" | "CLOSED" = "OPEN"): RelatedIssueRef => ({ nodeId, repo: "fake/repo", number, url: `https://ghes/fake/repo/issues/${number}`, title: `課題 ${number}`, state });
  const count = (sql: string, ...args: string[]) => (db.raw.prepare(sql).get(...args) as { n: number }).n;

  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    repo.ensureProject({ id: P1, owner: "fake", ownerType: "org", number: 1 });
    for (const id of ["A", "B", "C"]) repo.saveIssue(issue({ id, projectId: P1 }));
  });

  it("chưa quan sát → vắng; saveRelations rồi getRelations trả đúng cha, total, con theo thứ tự (kể cả null)", () => {
    expect(repo.getRelations(["A", "B"])).toEqual(new Map());
    const a: IssueRelations = { parent: null, subIssues: { total: 4, nodes: [ref("C", 3, "CLOSED"), ref("B", 2), null, ref("X", 10)] } };
    const b: IssueRelations = { parent: ref("A", 1), subIssues: { total: 0, nodes: [] } };
    repo.saveRelations("A", a);
    repo.saveRelations("B", b);
    expect(repo.getRelations(["A", "B", "C"])).toEqual(new Map([["A", a], ["B", b]]));
  });

  it("saveRelations thay toàn bộ: danh sách ngắn hơn xoá vị trí thừa, cha đổi/bỏ; issue lạ → ném (FK)", () => {
    repo.saveRelations("A", { parent: ref("C", 3), subIssues: { total: 3, nodes: [ref("B", 2), ref("X", 10), null] } });
    const next = { parent: null, subIssues: { total: 1, nodes: [ref("X", 10)] } };
    repo.saveRelations("A", next);
    expect(repo.getRelations(["A"]).get("A")).toEqual(next);
    expect(count("SELECT COUNT(*) AS n FROM issue_sub_issue WHERE parent_id = ?", "A")).toBe(1);
    expect(() => repo.saveRelations("KHONG_CO", next)).toThrow();
  });

  it("getRelations với 600 id: đủ (chia lô)", () => {
    const ids = Array.from({ length: 600 }, (_, i) => `R${i}`);
    for (const id of ids) {
      repo.saveIssue(issue({ id, projectId: P1 }));
      repo.saveRelations(id, { parent: null, subIssues: { total: 1, nodes: [ref("A", 1)] } });
    }
    const got = repo.getRelations(ids);
    expect(got.size).toBe(600);
    expect(got.get("R599")?.subIssues.nodes).toEqual([ref("A", 1)]);
  });

  it("saveProjectIssue: status ghi khi có (kể cả null), vắng thì giữ; hàng mới vắng status → NULL; listBoardsOf trả status", () => {
    repo.saveProjectIssue({ projectId: P1, issueId: "A", closed: false, onBoard: true });
    expect(repo.listBoardsOf(["A"])[0]?.status).toBeNull();
    repo.saveProjectIssue({ projectId: P1, issueId: "A", closed: false, onBoard: true, status: "Doing" });
    expect(repo.listBoardsOf(["A"])[0]?.status).toBe("Doing");
    repo.saveProjectIssue({ projectId: P1, issueId: "A", closed: true, onBoard: true });
    expect(repo.listBoardsOf(["A"])[0]).toMatchObject({ closed: true, status: "Doing" });
    repo.saveProjectIssue({ projectId: P1, issueId: "A", closed: true, onBoard: true, status: null });
    expect(repo.listBoardsOf(["A"])[0]?.status).toBeNull();
  });

  it("AC-13 purgeIssues xoá issue_relation + danh sách con của issue bị xoá; danh sách con của issue khác trỏ tới nó giữ nguyên", () => {
    repo.saveProjectIssue({ projectId: P1, issueId: "A", closed: false, onBoard: true });
    repo.saveProjectIssue({ projectId: P1, issueId: "B", closed: false, onBoard: true });
    repo.saveRelations("A", { parent: null, subIssues: { total: 1, nodes: [ref("B", 2)] } });
    repo.saveRelations("B", { parent: ref("A", 1), subIssues: { total: 1, nodes: [ref("C", 3)] } });
    repo.saveAssigneeSet("B", { logins: [], total: 0 }, T);
    repo.purgeIssues(["B"]);
    expect(repo.getIssue("B")).toBeUndefined();
    expect(count("SELECT COUNT(*) AS n FROM issue_relation WHERE issue_id = ?", "B")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM issue_sub_issue WHERE parent_id = ?", "B")).toBe(0);
    expect(repo.getRelations(["A"]).get("A")?.subIssues.nodes).toEqual([ref("B", 2)]);
  });
});
