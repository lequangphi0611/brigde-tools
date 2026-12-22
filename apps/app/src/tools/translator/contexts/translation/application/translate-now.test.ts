import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteTranslationJobRepository } from "../infrastructure/sqlite-translation-job-repository.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { TranslationRequester } from "../domain/translation-job.ts";
import type { IssueContentReader, IssueContentSnapshot } from "./issue-content-reader.port.ts";
import type { JobKeyCheckResult } from "./job-key-check.port.ts";
import { TranslateNow, type TranslateNowOptions } from "./translate-now.ts";

const ALL: ProjectScope = { kind: "all" };
const ADMIN: TranslationRequester = { userId: 1, keyRule: "app" };
const MEM: TranslationRequester = { userId: 7, keyRule: "requester" };
const asAdmin: TranslateNowOptions = { scope: ALL, requester: ADMIN };

const content = (contentId: string, kind: "title" | "body" | "comment", text: string, hash = `h-${contentId}`) => ({ contentId, kind, text, hash, createdAt: null });

let issues: Map<string, IssueContentSnapshot>;
let repo: SqliteTranslationJobRepository;
let uow: SqliteUnitOfWork;
let useCase: TranslateNow;
let outOfScope: Set<string>;
let keyCheck: JobKeyCheckResult;
let keyChecks: TranslationRequester[];
const clock = new ControllableClock();

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  repo = new SqliteTranslationJobRepository(db);
  uow = new SqliteUnitOfWork(db);
  clock.set("2026-12-01T03:00:00.000Z");
  issues = new Map();
  outOfScope = new Set();
  keyCheck = { ok: true };
  keyChecks = [];
  const reader: IssueContentReader = {
    read: () => undefined,
    readAll: (id) => issues.get(id),
    isInScope: (id, scope) => issues.has(id) && (scope.kind === "all" || !outOfScope.has(id)),
  };
  const keys = { check: (r: TranslationRequester) => (keyChecks.push(r), keyCheck) };
  useCase = new TranslateNow({ reader, jobs: repo, unitOfWork: uow, clock, keyCheck: keys });
  issues.set("A", { projectId: "p", closed: false, listening: true, title: "t", contents: [content("title:A", "title", "題"), content("body:A", "body", "本文"), content("comment:c1", "comment", "  ")] });
});

describe("011 AC-13 TranslateNow", () => {
  it("issue không có → issue_not_found, không ghi gì", () => {
    expect(useCase.run("Z", asAdmin)).toEqual({ kind: "issue_not_found" });
    expect(repo.list()).toEqual([]);
  });
  it("issue chỉ có mốc → queued 0, không tạo job", () => {
    issues.set("E", { projectId: "p", closed: false, listening: true, title: null, contents: [] });
    expect(useCase.run("E", asAdmin)).toEqual({ kind: "queued", count: 0 });
    expect(repo.list()).toEqual([]);
  });
  it("tạo job requested cho nội dung có chữ; gọi lần hai không tạo mục trùng", () => {
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 2 });
    const [job] = repo.list();
    expect(job).toMatchObject({ projectId: "p", issueId: "A", status: "queued", priority: 2, createdAt: "2026-12-01T03:00:00.000Z" });
    expect(job!.items).toEqual([{ contentId: "title:A", reason: "requested" }, { contentId: "body:A", reason: "requested" }]);
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 0 });
    expect(repo.list()).toHaveLength(1);
    expect(repo.list()[0]!.items).toHaveLength(2);
  });
  it("job failed (kể cả input_too_large): mở lại, mục chọn thành requested", () => {
    const j = repo.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A", "body:A"], reason: "new_issue", occurredAt: "2026-12-01T01:00:00.000Z" });
    const claimed = repo.claimNext("2026-12-01T02:00:00.000Z")!;
    repo.fail(claimed.id, "input_too_large", "2026-12-01T02:00:00.000Z");
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 2 });
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j.id)).toMatchObject({ status: "queued", attempts: 0, nextAttemptAt: null, lastError: null });
    expect(repo.get(j.id)!.items.every((i) => i.reason === "requested")).toBe(true);
  });
  it("issue có job running: tạo job queued riêng chỉ với nội dung ngoài job running", () => {
    repo.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_comment", occurredAt: "2026-12-01T01:00:00.000Z" });
    repo.claimNext("2026-12-01T02:00:00.000Z");
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 1 });
    const jobs = repo.list();
    expect(jobs.map((j) => j.status)).toEqual(["running", "queued"]);
    expect(jobs[1]!.items).toEqual([{ contentId: "body:A", reason: "requested" }]);
  });
  it("bỏ nội dung đã có bản dịch hiện hành, tính bản dịch cũ", () => {
    repo.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A", "body:A"], reason: "new_issue", occurredAt: "t" });
    const job = repo.claimNext("2026-12-01T02:00:00.000Z")!;
    repo.complete(job.id, [
      { contentId: "title:A", issueId: "A", sourceHash: "h-title:A", text: "vi", model: null, translatedAt: "t" },
      { contentId: "body:A", issueId: "A", sourceHash: "cũ", text: "vi", model: null, translatedAt: "t" },
    ]);
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 1 });
    expect(repo.list()[0]!.items).toEqual([{ contentId: "body:A", reason: "requested" }]);
  });
  it("job requested ghi chung với ContentChanged: new_comment thắng requested", () => {
    useCase.run("A", asAdmin);
    repo.enqueue({ projectId: "p", issueId: "A", contentIds: ["body:A"], reason: "new_comment", occurredAt: "2026-12-01T04:00:00.000Z" });
    expect(repo.list()[0]!.items).toEqual([{ contentId: "title:A", reason: "requested" }, { contentId: "body:A", reason: "new_comment" }]);
    expect(repo.list()[0]!.priority).toBe(2);
  });
});

describe("116 AC-17 TranslateNow theo người gọi", () => {
  const ONLY: ProjectScope = { kind: "only", projectIds: new Set(["p"]) };
  const asMember: TranslateNowOptions = { scope: ONLY, requester: MEM };

  it("ngoài phạm vi → issue_not_found, không ghi, không kiểm key", () => {
    outOfScope.add("A");
    expect(useCase.run("A", asMember)).toEqual({ kind: "issue_not_found" });
    expect(repo.list()).toEqual([]);
    expect(keyChecks).toEqual([]);
  });

  it("member trong phạm vi: kiểm key với người yêu cầu, ghi job mang người bấm", () => {
    expect(useCase.run("A", asMember)).toEqual({ kind: "queued", count: 2 });
    expect(keyChecks).toEqual([MEM]);
    expect(repo.list()[0]).toMatchObject({ requester: MEM, lastKeySource: null });
  });

  it("count 0 → queued 0, không gọi JobKeyCheck", () => {
    issues.set("E", { projectId: "p", closed: false, listening: true, title: null, contents: [] });
    keyCheck = { ok: false, reason: "key_not_set" };
    expect(useCase.run("E", asMember)).toEqual({ kind: "queued", count: 0 });
    expect(keyChecks).toEqual([]);
  });

  it("luật key không cho key → ai_unavailable + lý do, không ghi job", () => {
    for (const reason of ["key_not_set", "key_needs_reentry", "shared_key_off", "base_url_not_set", "base_url_needs_reentry"] as const) {
      keyCheck = { ok: false, reason };
      expect(useCase.run("A", asMember)).toEqual({ kind: "ai_unavailable", reason });
    }
    expect(repo.list()).toEqual([]);
  });

  it("luật app (admin) không kiểm key; job mang admin", () => {
    keyCheck = { ok: false, reason: "key_not_set" };
    expect(useCase.run("A", asAdmin)).toEqual({ kind: "queued", count: 2 });
    expect(keyChecks).toEqual([]);
    expect(repo.list()[0]!.requester).toEqual(ADMIN);
  });

  it("issue có job running: job queued riêng mang người bấm", () => {
    repo.enqueue({ projectId: "p", issueId: "A", contentIds: ["title:A"], reason: "new_comment", occurredAt: "2026-12-01T01:00:00.000Z" });
    repo.claimNext("2026-12-01T02:00:00.000Z");
    expect(useCase.run("A", asMember)).toEqual({ kind: "queued", count: 1 });
    expect(repo.list().map((j) => [j.status, j.requester])).toEqual([["running", null], ["queued", MEM]]);
  });
});
