import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteTrackingRepository } from "../../tracking/infrastructure/sqlite-tracking-repository.ts";
import { contentHash, type Content } from "../../tracking/domain/content.ts";
import type { StoredIssue } from "../../tracking/domain/issue.ts";
import { TrackingIssueContentReader } from "./tracking-issue-content-reader.ts";

const PID = "org:fake/1";
const content = (id: string, kind: Content["kind"], text: string, createdAt: string | null = null): Content => ({
  id, kind, ghId: kind === "comment" ? id.slice(8) : null, author: null, text, hash: contentHash(text), ghCreatedAt: createdAt, ghUpdatedAt: "2026-11-20T10:00:00Z", mentions: [],
});
const issue = (over: Partial<StoredIssue> = {}): StoredIssue => ({
  id: "A", projectId: PID, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "o/r", number: 1, url: "u", assignees: [], ...over,
});

let tracking: SqliteTrackingRepository;
let reader: TrackingIssueContentReader;
beforeEach(() => {
  tracking = new SqliteTrackingRepository(openAppStorage({ path: ":memory:" }));
  tracking.ensureProject({ id: PID, owner: "fake", ownerType: "org", number: 1 });
  reader = new TrackingIssueContentReader(tracking);
});

describe("TrackingIssueContentReader (AC-7, AC-8, AC-21)", () => {
  it("ánh xạ sang ReadContent, sắp title, body, comment theo createdAt; kèm title gốc và trạng thái đóng", () => {
    tracking.saveIssue(issue());
    tracking.upsertContents("A", [
      content("comment:c2", "comment", "コメント2", "2026-11-20T09:30:00Z"),
      content("comment:c1", "comment", "コメント1", "2026-11-20T09:00:00Z"),
      content("body:A", "body", "本文"),
      content("title:A", "title", "題名"),
    ]);
    const view = reader.read("A", ["comment:c2", "comment:c1", "body:A", "title:A"])!;
    expect(view.closed).toBe(false);
    expect(view.title).toBe("題名");
    expect(view.contents).toEqual([
      { contentId: "title:A", kind: "title", text: "題名", hash: contentHash("題名"), createdAt: null },
      { contentId: "body:A", kind: "body", text: "本文", hash: contentHash("本文"), createdAt: null },
      { contentId: "comment:c1", kind: "comment", text: "コメント1", hash: contentHash("コメント1"), createdAt: "2026-11-20T09:00:00Z" },
      { contentId: "comment:c2", kind: "comment", text: "コメント2", hash: contentHash("コメント2"), createdAt: "2026-11-20T09:30:00Z" },
    ]);
  });

  it("AC-8: chỉ trả mục được yêu cầu, title vẫn có để làm hint", () => {
    tracking.saveIssue(issue());
    tracking.upsertContents("A", [content("title:A", "title", "題名"), content("comment:c1", "comment", "x", "2026-11-20T09:00:00Z")]);
    const view = reader.read("A", ["comment:c1"])!;
    expect(view.contents.map((c) => c.contentId)).toEqual(["comment:c1"]);
    expect(view.title).toBe("題名");
  });

  it("AC-21: mục không còn tìm thấy thì bỏ; không có mục nào thì mảng rỗng", () => {
    tracking.saveIssue(issue());
    tracking.upsertContents("A", [content("body:A", "body", "本文")]);
    expect(reader.read("A", ["comment:cX", "body:A"])!.contents.map((c) => c.contentId)).toEqual(["body:A"]);
    expect(reader.read("A", ["comment:cX"])!.contents).toEqual([]);
  });

  it("AC-20: issue đóng thì closed = true; issue không tồn tại thì undefined; chưa có title thì null", () => {
    tracking.saveIssue(issue({ closed: true }));
    expect(reader.read("A", [])).toEqual({ closed: true, listening: true, title: null, contents: [] });
    expect(reader.read("khong-co", ["x"])).toBeUndefined();
  });

  it("đọc text mới nhất sau khi nội dung bị sửa (AC-9)", () => {
    tracking.saveIssue(issue());
    tracking.upsertContents("A", [content("body:A", "body", "旧")]);
    tracking.upsertContents("A", [content("body:A", "body", "新")]);
    expect(reader.read("A", ["body:A"])!.contents[0]).toMatchObject({ text: "新", hash: contentHash("新") });
  });

  it("011 readAll: mọi nội dung theo thứ tự; issue chỉ có mốc → rỗng; không có → undefined", () => {
    tracking.saveIssue(issue({ contentsLoaded: false }));
    expect(reader.readAll("A")).toEqual({ closed: false, listening: true, title: null, contents: [], projectId: PID });
    tracking.upsertContents("A", [
      content("comment:c1", "comment", "コメント1", "2026-11-20T09:00:00Z"),
      content("body:A", "body", "本文"),
      content("title:A", "title", "題名"),
    ]);
    const view = reader.readAll("A")!;
    expect(view.contents.map((c) => c.contentId)).toEqual(["title:A", "body:A", "comment:c1"]);
    expect(view.title).toBe("題名");
    expect(reader.readAll("khong-co")).toBeUndefined();
  });
});

describe("006b listening", () => {
  it("issue không theo dõi → listening = false", () => {
    tracking.saveIssue(issue({}));
    tracking.setListening("A", false);
    expect(reader.read("A", [])?.listening).toBe(false);
    tracking.setListening("A", null);
    expect(reader.read("A", [])?.listening).toBe(true);
  });
});

describe("116 isInScope (AC-5, AC-17)", () => {
  const P2 = "org:fake/2";
  const ONLY = (...ids: string[]) => ({ kind: "only", projectIds: new Set(ids) }) as const;

  it("phạm vi all: issue có → đúng; không có → sai", () => {
    tracking.saveIssue(issue());
    expect(reader.isInScope("A", { kind: "all" })).toBe(true);
    expect(reader.isInScope("khong-co", { kind: "all" })).toBe(false);
  });

  it("phạm vi only: chỉ khi issue đang nằm trên board thuộc phạm vi", () => {
    tracking.ensureProject({ id: P2, owner: "fake", ownerType: "org", number: 2 });
    tracking.saveIssue(issue());
    tracking.saveProjectIssue({ projectId: PID, issueId: "A", closed: false, onBoard: true });
    expect(reader.isInScope("A", ONLY(PID))).toBe(true);
    expect(reader.isInScope("A", ONLY(P2))).toBe(false);
    tracking.saveProjectIssue({ projectId: P2, issueId: "A", closed: false, onBoard: true });
    expect(reader.isInScope("A", ONLY(P2))).toBe(true);
    expect(reader.isInScope("khong-co", ONLY(PID))).toBe(false);
  });
});
