import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { contentHash } from "../../tracking/domain/content.ts";
import { trackedProjectId } from "../../tracking/domain/issue.ts";
import { SqliteTrackingRepository } from "../../tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../../translation/infrastructure/sqlite-translation-job-repository.ts";
import { IssueToastContentReader } from "./issue-toast-content-reader.ts";

const ref = { owner: "o", ownerType: "org" as const, number: 1 };
const pid = trackedProjectId(ref);
let db: Database;
let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let reader: IssueToastContentReader;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  reader = new IssueToastContentReader(tracking, jobs);
  tracking.ensureProject({ id: pid, ...ref });
});

const addIssue = () => {
  tracking.saveIssue({ id: "A", projectId: pid, ghUpdatedAt: "2026-11-20T10:00:00Z", closed: false, contentsLoaded: true, repo: "o/r", number: 1, url: "u", assignees: [] });
  tracking.upsertContents("A", [{ id: "title:A", kind: "title", ghId: null, author: null, text: "題名", hash: contentHash("題名"), ghCreatedAt: null, ghUpdatedAt: "2026-11-20T10:00:00Z", mentions: [] }]);
};
const translate = (text: string) =>
  db.raw
    .prepare("INSERT INTO content_translation (content_id, issue_id, source_hash, text, model, translated_at) VALUES ('title:A','A',?,?,NULL,'t') ON CONFLICT (content_id) DO UPDATE SET text = excluded.text")
    .run(contentHash("題名"), text);

describe("IssueToastContentReader", () => {
  it("issue không còn -> undefined", () => {
    expect(reader.read(pid, "A")).toBeUndefined();
  });
  it("chưa dịch -> titleVi null; chưa biết tên project -> null", () => {
    addIssue();
    expect(reader.read(pid, "A")).toEqual({ titleVi: null, projectTitle: null });
  });
  it("có bản dịch và tên project", () => {
    addIssue();
    translate("[vi] 題名");
    tracking.setProjectTitle(pid, "開発ボード");
    expect(reader.read(pid, "A")).toEqual({ titleVi: "[vi] 題名", projectTitle: "開発ボード" });
  });
  it("bản dịch stale (hash nguồn đã đổi) vẫn dùng", () => {
    addIssue();
    translate("[vi] cũ");
    tracking.upsertContents("A", [{ id: "title:A", kind: "title", ghId: null, author: null, text: "新題名", hash: contentHash("新題名"), ghCreatedAt: null, ghUpdatedAt: "2026-11-21T10:00:00Z", mentions: [] }]);
    expect(reader.read(pid, "A")?.titleVi).toBe("[vi] cũ");
  });
});
