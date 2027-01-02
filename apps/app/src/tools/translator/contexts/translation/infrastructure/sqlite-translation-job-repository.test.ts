import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { loadMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import type { ContentChange } from "../application/translation-job-repository.port.ts";
import type { ContentTranslation, TranslationRequester } from "../domain/translation-job.ts";
import { SqliteTranslationJobRepository } from "./sqlite-translation-job-repository.ts";

const T = (hm: string) => `2026-11-20T${hm}:00.000Z`;
const change = (issueId: string, contentIds: string[], reason: ContentChange["reason"], at = T("10:00")): ContentChange => ({
  projectId: "p", issueId, contentIds, reason, occurredAt: at,
});
const tr = (contentId: string, issueId = "A", text = "[vi]"): ContentTranslation => ({ contentId, issueId, sourceHash: "h", text, model: "fake", translatedAt: T("10:09") });

const ADMIN: TranslationRequester = { userId: 1, keyRule: "app" };
const MEM: TranslationRequester = { userId: 7, keyRule: "requester" };

let db: Database;
let repo: SqliteTranslationJobRepository;
beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  repo = new SqliteTranslationJobRepository(db);
});

describe("migration 0004", () => {
  it("có bảng job / job_content / content_translation và hai index unique có điều kiện", () => {
    expect(loadMigrations().some((m) => m.name === "0004-translation-job")).toBe(true);
    expect(db.schemaVersion()).toBe(loadMigrations().length);
    const names = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["job", "job_content", "content_translation"]));
    const idx = db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'job'").all() as Array<{ name: string }>;
    expect(idx.map((i) => i.name)).toEqual(expect.arrayContaining(["job_issue_waiting", "job_issue_running", "job_pick"]));
  });

  it("index unique: không thể chèn hai job queued/failed hay hai job running của một issue", () => {
    const ins = (status: string) =>
      db.raw.prepare("INSERT INTO job (project_id, issue_id, status, priority, attempts, created_at, updated_at) VALUES ('p','A',?,0,0,'t','t')").run(status);
    ins("queued");
    expect(() => ins("failed")).toThrow();
    expect(() => ins("queued")).toThrow();
    ins("running");
    expect(() => ins("running")).toThrow();
  });

  it("clearAllTables xoá cả bảng job và content_translation, id bắt đầu lại", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.complete(repo.claimNext(T("10:00"))!.id, [tr("title:A")]);
    repo.enqueue(change("B", ["title:B"], "new_issue"));
    clearAllTables(db);
    expect(repo.list()).toEqual([]);
    expect(repo.getTranslation("title:A")).toBeUndefined();
    expect(repo.enqueue(change("C", ["title:C"], "new_issue")).id).toBe(1);
  });
});

describe("enqueue (AC-1, AC-2, AC-16)", () => {
  it("tạo job queued: attempts 0, priority 1, next NULL, mục theo thứ tự", () => {
    const job = repo.enqueue(change("A", ["title:A", "body:A", "comment:c1"], "new_issue"));
    expect(job).toMatchObject({ projectId: "p", issueId: "A", status: "queued", attempts: 0, priority: 1, nextAttemptAt: null, lastError: null, startedAt: null, createdAt: T("10:00") });
    expect(job.items).toEqual([
      { contentId: "title:A", reason: "new_issue" },
      { contentId: "body:A", reason: "new_issue" },
      { contentId: "comment:c1", reason: "new_issue" },
    ]);
  });

  it("job chỉ edited có priority 0", () => {
    expect(repo.enqueue(change("A", ["body:A"], "edited")).priority).toBe(0);
  });

  it("gộp vào job queued: một job, created_at không đổi, reason mạnh hơn thắng", () => {
    const first = repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.enqueue(change("A", ["comment:c2"], "new_comment", T("10:05")));
    repo.enqueue(change("A", ["body:A"], "edited", T("10:06")));
    repo.enqueue(change("A", ["comment:c1"], "edited", T("10:07")));
    const jobs = repo.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: first.id, createdAt: T("10:00"), updatedAt: T("10:07") });
    expect(jobs[0]!.items).toEqual([
      { contentId: "comment:c1", reason: "new_comment" },
      { contentId: "comment:c2", reason: "new_comment" },
      { contentId: "body:A", reason: "edited" },
    ]);
  });

  it("mở lại job failed: queued, attempts 0, giữ last_error và mục cũ", () => {
    const j = repo.enqueue(change("A", ["body:A"], "edited"));
    repo.claimNext(T("10:00"));
    repo.fail(j.id, "bad_output", T("10:01"));
    expect(repo.get(j.id)).toMatchObject({ status: "failed", lastError: "bad_output" });
    repo.enqueue(change("A", ["comment:c5"], "new_comment", T("11:00")));
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j.id)).toMatchObject({ status: "queued", attempts: 0, nextAttemptAt: null, lastError: "bad_output", priority: 1 });
    expect(repo.get(j.id)!.items.map((i) => i.contentId)).toEqual(["body:A", "comment:c5"]);
  });

  it("AC-6: job running không bị sửa, job mới queued tách riêng", () => {
    const j1 = repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    const j2 = repo.enqueue(change("A", ["comment:c9"], "new_comment", T("10:01")));
    expect(j2.id).not.toBe(j1.id);
    expect(repo.get(j1.id)).toMatchObject({ status: "running" });
    expect(repo.get(j1.id)!.items).toEqual([{ contentId: "comment:c1", reason: "new_comment" }]);
    expect(repo.get(j2.id)).toMatchObject({ status: "queued" });
  });
});

describe("claimNext (AC-3, AC-6)", () => {
  it("priority giảm dần, rồi created_at, rồi id; đặt running, attempts + 1, started_at", () => {
    repo.enqueue(change("X", ["body:X"], "edited", T("10:00")));
    repo.enqueue(change("Y", ["comment:y"], "new_comment", T("10:05")));
    repo.enqueue(change("Z", ["title:Z"], "new_issue", T("10:06")));
    const order = [1, 2, 3].map(() => repo.claimNext(T("11:00"))!);
    expect(order.map((j) => j.issueId)).toEqual(["Y", "Z", "X"]);
    expect(order[0]).toMatchObject({ status: "running", attempts: 1, startedAt: T("11:00") });
    expect(repo.claimNext(T("11:00"))).toBeUndefined();
  });

  it("cùng priority thì job tạo sớm hơn trước", () => {
    repo.enqueue(change("B", ["comment:b"], "new_comment", T("10:02")));
    repo.enqueue(change("A", ["comment:a"], "new_comment", T("10:01")));
    expect(repo.claimNext(T("11:00"))!.issueId).toBe("A");
  });

  it("chỉ lấy job tới next_attempt_at", () => {
    const j = repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.claimNext(T("10:00"));
    repo.reschedule(j.id, { attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" }, T("10:00"));
    expect(repo.claimNext("2026-11-20T10:00:59.000Z")).toBeUndefined();
    expect(repo.claimNext(T("10:01"))).toMatchObject({ id: j.id, attempts: 2 });
  });

  it("không lấy job của issue đang có job running; không lấy job failed", () => {
    repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    repo.enqueue(change("A", ["comment:c2"], "new_comment", T("10:01")));
    expect(repo.claimNext(T("10:02"))).toBeUndefined();
    const failed = repo.enqueue(change("B", ["title:B"], "new_issue"));
    const claimed = repo.claimNext(T("10:02"))!;
    expect(claimed.id).toBe(failed.id);
    repo.fail(claimed.id, "input_too_large", T("10:03"));
    expect(repo.claimNext(T("10:04"))).toBeUndefined();
  });
});

describe("complete / drop / keepItems", () => {
  it("complete ghi đè content_translation và xoá job (cascade mục)", () => {
    const j = repo.enqueue(change("A", ["title:A", "body:A"], "new_issue"));
    repo.claimNext(T("10:00"));
    repo.complete(j.id, [tr("title:A", "A", "v1"), tr("body:A")]);
    repo.enqueue(change("A", ["title:A"], "edited", T("10:20")));
    const j2 = repo.claimNext(T("10:20"))!;
    repo.complete(j2.id, [tr("title:A", "A", "v2")]);
    expect(repo.list()).toEqual([]);
    expect(db.raw.prepare("SELECT count(*) n FROM job_content").get()).toMatchObject({ n: 0 });
    expect(repo.getTranslation("title:A")).toMatchObject({ text: "v2", sourceHash: "h", model: "fake", translatedAt: T("10:09") });
    expect(repo.getTranslation("body:A")).toBeDefined();
  });

  it("keepItems bỏ mục không còn; không còn mục thì xoá job", () => {
    const j = repo.enqueue(change("A", ["comment:cX", "body:A"], "new_comment"));
    expect(repo.keepItems(j.id, ["body:A"])).toBe(1);
    expect(repo.get(j.id)!.items).toEqual([{ contentId: "body:A", reason: "new_comment" }]);
    expect(repo.keepItems(j.id, [])).toBe(0);
    expect(repo.get(j.id)).toBeUndefined();
  });

  it("drop xoá job", () => {
    const j = repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.drop(j.id);
    expect(repo.counts()).toEqual({ queued: 0, running: 0, failed: 0 });
  });
});

describe("reschedule / fail (AC-11..17)", () => {
  it("reschedule: queued với attempts, next, last_error", () => {
    const j = repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.claimNext(T("10:00"));
    repo.reschedule(j.id, { attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" }, T("10:00"));
    expect(repo.get(j.id)).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" });
  });

  it("AC-17: reschedule khi đã có job queued cùng issue thì gộp vào đó và xoá job vừa lỗi", () => {
    const j1 = repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    const j2 = repo.enqueue(change("A", ["comment:c2"], "new_comment", T("10:00")));
    repo.reschedule(j1.id, { attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" }, T("10:00"));
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j1.id)).toBeUndefined();
    expect(repo.get(j2.id)).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: T("10:01") });
    expect(repo.get(j2.id)!.items.map((i) => i.contentId)).toEqual(["comment:c2", "comment:c1"]);
  });

  it("AC-17: fail khi đã có job queued cùng issue thì gộp mục lỗi vào job queued, không còn failed", () => {
    const j1 = repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    const j2 = repo.enqueue(change("A", ["comment:c2"], "new_comment", T("10:00")));
    repo.fail(j1.id, "bad_output", T("10:05"));
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j2.id)).toMatchObject({ status: "queued", attempts: 0, lastError: "bad_output" });
    expect(repo.get(j2.id)!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c2"]);
  });
});

describe("recover (AC-18)", () => {
  it("running → queued, next NULL, giữ attempts; queued/failed giữ nguyên", () => {
    const a = repo.enqueue(change("A", ["title:A"], "new_issue"));
    const c = repo.enqueue(change("C", ["title:C"], "new_issue", T("10:01")));
    repo.enqueue(change("B", ["title:B"], "new_issue", T("10:02")));
    repo.claimNext(T("10:03")); // A
    repo.claimNext(T("10:03")); // C
    repo.fail(c.id, "input_too_large", T("10:04"));
    expect(repo.counts()).toEqual({ queued: 1, running: 1, failed: 1 });
    expect(repo.recover(T("12:00"), 3)).toBe(1);
    expect(repo.get(a.id)).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: null });
    expect(repo.counts()).toEqual({ queued: 2, running: 0, failed: 1 });
    expect(repo.get(c.id)).toMatchObject({ status: "failed" });
  });

  it("gộp với job queued cùng issue", () => {
    const j1 = repo.enqueue(change("A", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    const j3 = repo.enqueue(change("A", ["comment:c3"], "new_comment", T("10:01")));
    expect(repo.recover(T("12:00"), 3)).toBe(1);
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j1.id)).toBeUndefined();
    expect(repo.get(j3.id)).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: null });
    expect(repo.get(j3.id)!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c3"]);
  });
});

describe("recover xét maxAttempts (AC-18 bổ sung)", () => {
  it("job running đã dùng hết lượt → failed internal, không được lấy lại", () => {
    const j = repo.enqueue(change("C", ["title:C"], "new_issue"));
    db.raw.prepare("UPDATE job SET status = 'running', attempts = 3 WHERE id = ?").run(j.id);
    expect(repo.recover(T("12:00"), 3)).toBe(1);
    expect(repo.get(j.id)).toMatchObject({ status: "failed", lastError: "internal", attempts: 3 });
    expect(repo.claimNext(T("13:00"))).toBeUndefined();
  });
  it("gộp như AC-17 nếu issue có job queued: một job queued chứa cả hai, không còn failed", () => {
    const j1 = repo.enqueue(change("C", ["comment:c1"], "new_comment"));
    repo.claimNext(T("10:00"));
    db.raw.prepare("UPDATE job SET attempts = 3 WHERE id = ?").run(j1.id);
    const j2 = repo.enqueue(change("C", ["comment:c2"], "new_comment", T("10:01")));
    repo.recover(T("12:00"), 3);
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j2.id)).toMatchObject({ status: "queued", attempts: 0, lastError: "internal" });
    expect(repo.get(j2.id)!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c2"]);
  });
});

describe("job input_too_large (AC-16 sửa sau review)", () => {
  it("thay đổi mới mở lại job chỉ với mục mới, attempts 0", () => {
    const j = repo.enqueue(change("A", ["body:A"], "edited"));
    repo.claimNext(T("10:00"));
    repo.fail(j.id, "input_too_large", T("10:01"));
    repo.enqueue(change("A", ["comment:c5"], "new_comment", T("11:00")));
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j.id)).toMatchObject({ status: "queued", attempts: 0, priority: 1, lastError: null });
    expect(repo.get(j.id)!.items).toEqual([{ contentId: "comment:c5", reason: "new_comment" }]);
  });
  it("fail input_too_large khi đã có job queued cùng issue: job queued giữ nguyên, job lỗi bị bỏ", () => {
    const j1 = repo.enqueue(change("A", ["body:A"], "edited"));
    repo.claimNext(T("10:00"));
    const j2 = repo.enqueue(change("A", ["comment:c2"], "new_comment", T("10:00")));
    const before = repo.get(j2.id);
    repo.fail(j1.id, "input_too_large", T("10:05"));
    expect(repo.list()).toHaveLength(1);
    expect(repo.get(j1.id)).toBeUndefined();
    expect(repo.get(j2.id)).toEqual(before);
  });
});

describe("counts", () => {
  it("đếm theo trạng thái", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.enqueue(change("B", ["title:B"], "new_issue", T("10:01")));
    repo.enqueue(change("C", ["title:C"], "new_issue", T("10:02")));
    repo.claimNext(T("10:03"));
    const second = repo.claimNext(T("10:03"))!;
    repo.fail(second.id, "input_too_large", T("10:04"));
    expect(repo.counts()).toEqual({ queued: 1, running: 1, failed: 1 });
  });
});

describe("006c AC-5 chuyển trạng thái chỉ từ running", () => {
  it("job queued: complete/reschedule/fail ném, không đổi, không ghi content_translation", () => {
    const j = repo.enqueue(change("A", ["title:A"], "new_issue"));
    const other = repo.enqueue(change("B", ["title:B"], "new_issue"));
    expect(() => repo.complete(j.id, [tr("title:A")])).toThrow();
    expect(() => repo.reschedule(j.id, { attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" }, T("10:00"))).toThrow();
    expect(() => repo.fail(j.id, "bad_output", T("10:00"))).toThrow();
    expect(repo.get(j.id)).toEqual(j);
    expect(repo.get(other.id)).toEqual(other);
    expect(repo.getTranslation("title:A")).toBeUndefined();
  });
  it("job không tồn tại: ba lệnh đều ném", () => {
    expect(() => repo.complete(999, [])).toThrow();
    expect(() => repo.reschedule(999, { attempts: 1, nextAttemptAt: T("10:01"), lastError: "timeout" }, T("10:00"))).toThrow();
    expect(() => repo.fail(999, "bad_output", T("10:00"))).toThrow();
  });
});

describe("006c earliestNextAttemptAt", () => {
  it("nhỏ nhất của job queued có next_attempt_at > now; bỏ qua null, quá khứ, job không queued", () => {
    expect(repo.earliestNextAttemptAt(T("10:00"))).toBeUndefined();
    for (const [id, at] of [["A", "10:05"], ["B", "10:02"], ["C", "09:00"]] as const) {
      repo.enqueue(change(id, [`title:${id}`], "new_issue"));
      const j = repo.claimNext(T("10:00"))!;
      repo.reschedule(j.id, { attempts: 1, nextAttemptAt: T(at), lastError: "timeout" }, T("10:00"));
    }
    repo.enqueue(change("D", ["title:D"], "new_issue")); // next_attempt_at NULL
    expect(repo.earliestNextAttemptAt(T("10:00"))).toBe(T("10:02"));
    expect(repo.earliestNextAttemptAt(T("10:02"))).toBe(T("10:05"));
    expect(repo.earliestNextAttemptAt(T("10:05"))).toBeUndefined();
  });
});

describe("phương thức đọc cho read model (008)", () => {
  it("listTranslationsForIssue / listTranslations chỉ trả đúng issue / đúng id", () => {
    repo.enqueue(change("A", ["title:A", "body:A"], "new_issue"));
    repo.enqueue(change("B", ["title:B"], "new_issue"));
    const a = repo.claimNext(T("10:00"))!;
    repo.complete(a.id, [tr("title:A"), tr("body:A")]);
    const b = repo.claimNext(T("10:00"))!;
    repo.complete(b.id, [tr("title:B", "B")]);
    expect(repo.listTranslationsForIssue("A").map((t) => t.contentId)).toEqual(["body:A", "title:A"]);
    expect(repo.listTranslationsForIssue("zzz")).toEqual([]);
    expect(repo.listTranslations(["title:B", "title:A", "khong-co"]).map((t) => t.contentId)).toEqual(["title:A", "title:B"]);
    expect(repo.listTranslations([])).toEqual([]);
    const many = Array.from({ length: 1200 }, (_, i) => `x${i}`);
    expect(repo.listTranslations([...many, "title:A"]).map((t) => t.contentId)).toEqual(["title:A"]);
  });

  it("listJobsForIssue trả job (kèm mục) của đúng issue, theo id", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    repo.enqueue(change("B", ["title:B"], "new_issue"));
    repo.claimNext(T("10:00")); // A running
    repo.enqueue(change("A", ["body:A"], "edited", T("10:01"))); // A: thêm job queued
    const jobs = repo.listJobsForIssue("A");
    expect(jobs.map((j) => [j.status, j.items.map((i) => i.contentId)])).toEqual([["running", ["title:A"]], ["queued", ["body:A"]]]);
    expect(repo.listJobsForIssue("B")).toHaveLength(1);
    expect(repo.listJobsForIssue("zzz")).toEqual([]);
  });
});

describe("011 AC-13 requestTranslation", () => {
  const req = (issueId: string, contentIds: string[], at = T("11:00")) => ({ projectId: "p", issueId, contentIds, occurredAt: at, requester: ADMIN });
  const run = (issueId: string) => db.raw.prepare("INSERT INTO job (project_id, issue_id, status, priority, attempts, created_at, updated_at) VALUES ('p',?,'running',1,1,'t','t')").run(issueId);

  it("tạo job queued priority 2 với mục requested", () => {
    const job = repo.requestTranslation(req("A", ["x", "y"]));
    expect(job).toMatchObject({ status: "queued", priority: 2, attempts: 0, nextAttemptAt: null, createdAt: T("11:00") });
    expect(job.items).toEqual([{ contentId: "x", reason: "requested" }, { contentId: "y", reason: "requested" }]);
    expect(repo.get(job.id)).toEqual(job);
  });

  it("gộp vào job queued: giữ mục cũ, không trùng, priority 2", () => {
    const first = repo.enqueue(change("A", ["a"], "new_comment"));
    const job = repo.requestTranslation(req("A", ["b"]));
    expect(job.id).toBe(first.id);
    expect(job.items).toEqual([{ contentId: "a", reason: "new_comment" }, { contentId: "b", reason: "requested" }]);
    expect(job.priority).toBe(2);
    expect(repo.list()).toHaveLength(1);
  });

  it("mở lại job failed, ghi đè reason cũ, cả khi input_too_large", () => {
    const j = repo.enqueue(change("A", ["a", "b"], "new_issue"));
    db.raw.prepare("UPDATE job SET status='failed', attempts=3, last_error='input_too_large' WHERE id=?").run(j.id);
    const job = repo.requestTranslation(req("A", ["a", "b"]));
    expect(job).toMatchObject({ id: j.id, status: "queued", attempts: 0, nextAttemptAt: null, lastError: null });
    expect(job.items.map((i) => i.reason)).toEqual(["requested", "requested"]);
    expect(repo.list()).toHaveLength(1);
  });

  it("issue có job running: tạo job queued riêng", () => {
    run("A");
    const job = repo.requestTranslation(req("A", ["z"]));
    expect(job.status).toBe("queued");
    expect(repo.list().map((x) => x.status)).toEqual(["running", "queued"]);
  });

  it("claimNext lấy job requested trước job new_issue tạo sớm hơn", () => {
    repo.enqueue(change("A", ["a"], "new_issue", T("09:00")));
    repo.requestTranslation(req("B", ["b"], T("10:00")));
    expect(repo.claimNext(T("12:00"))!.issueId).toBe("B");
  });
});

describe("failedCountsByReason (009 AC-21)", () => {
  const fail = (issueId: string, code: "timeout" | "input_too_large" | "bad_output") => {
    repo.enqueue(change(issueId, [`title:${issueId}`], "new_issue"));
    repo.fail(repo.claimNext(T("10:00"))!.id, code, T("10:01"));
  };

  it("không có job lỗi → {}", () => {
    expect(repo.failedCountsByReason()).toEqual({});
  });

  it("chỉ đếm job failed, nhóm theo lastError; job queued có lastError không tính", () => {
    fail("A", "timeout");
    fail("B", "timeout");
    fail("C", "input_too_large");
    repo.enqueue(change("D", ["title:D"], "new_issue"));
    const d = repo.claimNext(T("10:02"))!;
    repo.reschedule(d.id, { attempts: 1, nextAttemptAt: T("11:00"), lastError: "bad_output" }, T("10:02"));
    expect(repo.failedCountsByReason()).toEqual({ timeout: 2, input_too_large: 1 });
  });
});

describe("006b huỷ, dịch lại, listQueue, recover job đang huỷ", () => {
  it("cancelForIssue xoá queued/failed, đặt cancelRequestedAt cho running (một lần), idempotent", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    const running = repo.claimNext(T("10:00"))!;
    repo.enqueue(change("A", ["comment:c1"], "new_comment", T("10:01"))); // queued cùng issue
    repo.enqueue(change("B", ["title:B"], "new_issue"));
    expect(repo.cancelForIssue("A", T("10:02"))).toEqual({ queued: 1, running: 1, runningJobIds: [running.id] });
    expect(repo.get(running.id)?.cancelRequestedAt).toBe(T("10:02"));
    expect(repo.list().map((j) => [j.issueId, j.status])).toEqual([["A", "running"], ["B", "queued"]]);
    expect(repo.cancelForIssue("A", T("10:03"))).toEqual({ queued: 0, running: 0, runningJobIds: [] });
    expect(repo.get(running.id)?.cancelRequestedAt).toBe(T("10:02"));
  });

  it("recover xoá job running đang huỷ, không tính vào số trả về, không trả về queued", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    const a = repo.claimNext(T("10:00"))!;
    repo.enqueue(change("B", ["title:B"], "new_issue"));
    repo.claimNext(T("10:00"));
    repo.cancelForIssue("A", T("10:01"));
    expect(repo.recover(T("12:00"), 3)).toBe(1);
    expect(repo.get(a.id)).toBeUndefined();
    expect(repo.list().map((j) => [j.issueId, j.status, j.cancelRequestedAt])).toEqual([["B", "queued", null]]);
  });

  it("retryFailed: failed → queued, attempts 0, lastError null; không phải failed / không có thì báo", () => {
    repo.enqueue(change("A", ["title:A"], "new_issue"));
    const job = repo.claimNext(T("10:00"))!;
    expect(repo.retryFailed(job.id, T("10:01"), ADMIN)).toBe("not_failed");
    repo.fail(job.id, "input_too_large", T("10:02"));
    expect(repo.retryFailed(job.id, T("10:03"), ADMIN)).toBe("ok");
    expect(repo.get(job.id)).toMatchObject({ status: "queued", attempts: 0, lastError: null, nextAttemptAt: null, createdAt: T("10:00"), updatedAt: T("10:03") });
    expect(repo.get(job.id)?.items).toEqual([{ contentId: "title:A", reason: "new_issue" }]);
    expect(repo.retryFailed(999, T("10:04"), ADMIN)).toBe("not_found");
  });

  it("listQueue chia ba nhóm; waiting theo priority giảm dần, createdAt, id", () => {
    repo.enqueue(change("E", ["body:E"], "edited", T("10:00"))); // priority 0
    repo.enqueue(change("N", ["title:N"], "new_issue", T("10:05"))); // 1
    repo.enqueue(change("M", ["title:M"], "new_issue", T("10:01"))); // 1
    repo.enqueue(change("R", ["title:R"], "new_issue", T("09:00")));
    repo.enqueue(change("F", ["title:F"], "new_issue", T("08:00")));
    const f = repo.claimNext(T("10:10"))!; // F chạy trước (priority 1, sớm nhất)
    repo.fail(f.id, "input_too_large", T("10:11"));
    const r = repo.claimNext(T("10:12"))!; // R
    const q = repo.listQueue();
    expect(q.running.map((j) => j.id)).toEqual([r.id]);
    expect(q.failed.map((j) => j.issueId)).toEqual(["F"]);
    expect(q.waiting.map((j) => j.issueId)).toEqual(["M", "N", "E"]);
  });
});

describe("116 AC-16 người yêu cầu + nguồn key (SQLite)", () => {
  const req = (issueId: string, contentIds: string[], requester: TranslationRequester, at = T("11:00")) => ({ projectId: "p", issueId, contentIds, occurredAt: at, requester });
  const row = (id: number) => db.raw.prepare("SELECT requester_user_id, requester_key_rule, last_key_source FROM job WHERE id = ?").get(id);

  it("enqueue (poll) tạo job không người yêu cầu, chưa nguồn key", () => {
    const job = repo.enqueue(change("A", ["title:A"], "new_issue"));
    expect(job).toMatchObject({ requester: null, lastKeySource: null });
    expect(row(job.id)).toEqual({ requester_user_id: null, requester_key_rule: null, last_key_source: null });
  });

  it("requestTranslation tạo job mang người bấm; ghi đè người cũ khi gộp; poll gộp vào giữ người yêu cầu", () => {
    const job = repo.requestTranslation(req("A", ["x"], MEM));
    expect(job.requester).toEqual(MEM);
    expect(row(job.id)).toEqual({ requester_user_id: 7, requester_key_rule: "requester", last_key_source: null });
    expect(repo.requestTranslation(req("A", ["y"], ADMIN)).requester).toEqual(ADMIN);
    expect(repo.enqueue(change("A", ["comment:c1"], "new_comment")).requester).toEqual(ADMIN);
    expect(repo.get(job.id)?.requester).toEqual(ADMIN);
  });

  it("AC-7 mục poll trong job queued + Dịch ngay của member: cùng job, người yêu cầu là member", () => {
    const polled = repo.enqueue(change("A", ["comment:c9"], "new_comment"));
    const job = repo.requestTranslation(req("A", ["title:A", "body:A"], MEM));
    expect(job.id).toBe(polled.id);
    expect(job.requester).toEqual(MEM);
    expect(job.items.map((i) => i.contentId)).toEqual(["comment:c9", "title:A", "body:A"]);
  });

  it("issue có job running + Dịch ngay → job queued riêng mang người bấm; job running giữ người yêu cầu của nó", () => {
    repo.requestTranslation(req("A", ["x"], ADMIN));
    const running = repo.claimNext(T("11:01"))!;
    const queued = repo.requestTranslation(req("A", ["y"], MEM, T("11:02")));
    expect(queued.id).not.toBe(running.id);
    expect(queued.requester).toEqual(MEM);
    expect(repo.get(running.id)?.requester).toEqual(ADMIN);
  });

  it("recordKeySource ghi nguồn key lên job running; claimNext/reschedule/fail giữ; job không running thì ném", () => {
    const job = repo.requestTranslation(req("A", ["x"], MEM));
    expect(() => repo.recordKeySource(job.id, "user")).toThrow();
    repo.claimNext(T("11:01"));
    repo.recordKeySource(job.id, "user");
    expect(repo.get(job.id)?.lastKeySource).toBe("user");
    repo.reschedule(job.id, { attempts: 1, nextAttemptAt: T("11:05"), lastError: "timeout" }, T("11:02"));
    expect(repo.get(job.id)).toMatchObject({ status: "queued", lastKeySource: "user", requester: MEM });
    repo.claimNext(T("11:06"));
    repo.recordKeySource(job.id, "app");
    repo.fail(job.id, "bad_output", T("11:07"));
    expect(repo.get(job.id)).toMatchObject({ status: "failed", lastKeySource: "app", requester: MEM });
    expect(row(job.id)).toEqual({ requester_user_id: 7, requester_key_rule: "requester", last_key_source: "app" });
  });

  it("reschedule/fail gộp vào job queued cùng issue: người yêu cầu của job đích nếu có, không thì của job lỗi", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    const a = repo.claimNext(T("11:01"))!;
    repo.enqueue(change("A", ["comment:c1"], "new_comment", T("11:02"))); // queued của poll, không người yêu cầu
    repo.fail(a.id, "bad_output", T("11:03"));
    expect(repo.list().map((j) => [j.status, j.requester])).toEqual([["queued", MEM]]);
    repo.requestTranslation(req("B", ["x"], MEM));
    const b = repo.claimNext(T("11:04"))!;
    repo.requestTranslation(req("B", ["y"], ADMIN, T("11:05")));
    repo.reschedule(b.id, { attempts: 1, nextAttemptAt: T("11:10"), lastError: "timeout" }, T("11:06"));
    expect(repo.listJobsForIssue("B").map((j) => [j.status, j.requester])).toEqual([["queued", ADMIN]]);
  });

  it("116 (A-1): fail lỗi key gộp vào job queued của poll → bỏ người yêu cầu; job queued có người bấm → giữ người đó", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    const a = repo.claimNext(T("11:01"))!;
    repo.recordKeySource(a.id, "user");
    const polled = repo.enqueue(change("A", ["comment:c1"], "new_comment", T("11:02"))); // queued của poll trong lúc chạy
    repo.fail(a.id, "key_rejected", T("11:03"), 0);
    expect(repo.list().map((j) => [j.id, j.status, j.requester, j.lastKeySource, j.lastError])).toEqual([[polled.id, "queued", null, null, "key_rejected"]]);
    expect(row(polled.id)).toEqual({ requester_user_id: null, requester_key_rule: null, last_key_source: null });

    repo.requestTranslation(req("B", ["x"], MEM));
    const b = repo.claimNext(T("11:04"))!;
    repo.requestTranslation(req("B", ["y"], MEM, T("11:05"))); // chính member bấm lại trong lúc chạy
    repo.fail(b.id, "key_unavailable", T("11:06"), 0);
    expect(repo.listJobsForIssue("B").map((j) => [j.status, j.requester])).toEqual([["queued", MEM]]);
  });

  it("retryFailed (Dịch lại ở Hàng đợi) ghi người bấm (admin, luật app)", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    const job = repo.claimNext(T("11:01"))!;
    repo.fail(job.id, "bad_output", T("11:02"));
    expect(repo.retryFailed(job.id, T("11:03"), ADMIN)).toBe("ok");
    expect(repo.get(job.id)).toMatchObject({ status: "queued", requester: ADMIN });
  });

  it("retryFailed đổi người yêu cầu thì bỏ nguồn key của lần chạy trước; cùng người thì giữ", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    repo.requestTranslation(req("B", ["x"], MEM));
    const a = repo.claimNext(T("11:01"))!;
    const b = repo.claimNext(T("11:01"))!;
    for (const j of [a, b]) {
      repo.recordKeySource(j.id, "user");
      repo.fail(j.id, "key_rejected", T("11:02"));
    }
    expect(repo.retryFailed(a.id, T("11:03"), ADMIN)).toBe("ok");
    expect(repo.get(a.id)).toMatchObject({ requester: ADMIN, lastKeySource: null });
    expect(repo.retryFailed(b.id, T("11:03"), MEM)).toBe("ok");
    expect(repo.get(b.id)).toMatchObject({ requester: MEM, lastKeySource: "user" });
  });

  it("recover giữ người yêu cầu và nguồn key (trả về queued hoặc failed internal)", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    const a = repo.claimNext(T("11:01"))!;
    repo.recordKeySource(a.id, "user");
    repo.requestTranslation(req("B", ["x"], MEM));
    const b = repo.claimNext(T("11:01"))!;
    db.raw.prepare("UPDATE job SET attempts = 3 WHERE id = ?").run(b.id);
    expect(repo.recover(T("12:00"), 3)).toBe(2);
    expect(repo.get(a.id)).toMatchObject({ status: "queued", requester: MEM, lastKeySource: "user" });
    expect(repo.get(b.id)).toMatchObject({ status: "failed", lastError: "internal", requester: MEM });
  });

  it("116 AC-18 fail lỗi key với attempts: lưu attempts trước lần chạy (không cộng lượt); poll mở lại → bỏ người yêu cầu; vắng attempts giữ như claim", () => {
    repo.requestTranslation(req("A", ["x"], MEM));
    const a = repo.claimNext(T("11:01"))!;
    expect(a.attempts).toBe(1);
    repo.recordKeySource(a.id, "user");
    repo.fail(a.id, "key_rejected", T("11:02"), 0);
    expect(repo.get(a.id)).toMatchObject({ status: "failed", lastError: "key_rejected", attempts: 0, requester: MEM, lastKeySource: "user" });
    expect(repo.failedCountsByReason()).toEqual({ key_rejected: 1 });
    const reopened = repo.enqueue(change("A", ["comment:c1"], "new_comment", T("11:03")));
    expect(reopened).toMatchObject({ id: a.id, status: "queued", attempts: 0, requester: null, lastKeySource: null, lastError: "key_rejected" });
    expect(row(a.id)).toEqual({ requester_user_id: null, requester_key_rule: null, last_key_source: null });

    repo.requestTranslation(req("B", ["x"], MEM));
    const b = repo.claimNext(T("11:04"))!;
    repo.fail(b.id, "bad_output", T("11:05"));
    expect(repo.get(b.id)).toMatchObject({ status: "failed", attempts: 1 });
  });
});

describe("waiting_since (222)", () => {
  const since = (issueId = "A") => repo.listJobsForIssue(issueId)[0]?.waitingSince;

  it("ghi lúc vào hàng, giờ hẹn thử lại, lúc khôi phục, lúc dịch lại; lấy job không đổi nó", () => {
    repo.enqueue(change("A", ["a"], "new_issue"));
    expect(since()).toBe(T("10:00"));
    const id = repo.claimNext(T("10:05"))!.id;
    expect(since()).toBe(T("10:00"));
    repo.reschedule(id, { attempts: 1, nextAttemptAt: T("10:10"), lastError: "timeout" }, T("10:06"));
    expect(since()).toBe(T("10:10"));
    repo.claimNext(T("10:11"));
    repo.recover(T("11:00"), 5);
    expect(since()).toBe(T("11:00"));
    repo.fail(repo.claimNext(T("11:01"))!.id, "timeout", T("11:02"));
    repo.retryFailed(id, T("12:00"), ADMIN);
    expect(since()).toBe(T("12:00"));
    repo.requestTranslation({ projectId: "p", issueId: "B", contentIds: ["b"], occurredAt: T("12:30"), requester: MEM });
    expect(since("B")).toBe(T("12:30"));
  });

  it("longestWaitingSince: chỉ job chạy được ngay; không có thì undefined", () => {
    expect(repo.longestWaitingSince(T("10:00"))).toBeUndefined();
    repo.enqueue(change("A", ["a"], "new_issue", T("10:00")));
    repo.enqueue(change("B", ["b"], "new_issue", T("09:00")));
    expect(repo.longestWaitingSince(T("10:30"))).toBe(T("09:00"));
    const b = repo.claimNext(T("10:30"))!;
    expect(b.issueId).toBe("B");
    expect(repo.longestWaitingSince(T("10:30"))).toBe(T("10:00"));
    repo.reschedule(b.id, { attempts: 1, nextAttemptAt: T("11:00"), lastError: "timeout" }, T("10:30"));
    repo.fail(repo.claimNext(T("10:31"))!.id, "timeout", T("10:31"));
    expect(repo.longestWaitingSince(T("10:40"))).toBeUndefined();
    expect(repo.longestWaitingSince(T("11:05"))).toBe(T("11:00"));
  });

  it("countQueued (226): job chạy được ngay và job hẹn giờ, không gồm đang chạy hay đã hỏng", () => {
    expect(repo.countQueued(T("10:00"))).toEqual({ ready: 0, later: 0 });
    for (const id of ["A", "B", "C", "D"]) repo.enqueue(change(id, [id], "new_issue", T("10:00")));
    expect(repo.countQueued(T("10:00"))).toEqual({ ready: 4, later: 0 });
    repo.reschedule(repo.claimNext(T("10:01"))!.id, { attempts: 1, nextAttemptAt: T("11:00"), lastError: "timeout" }, T("10:01"));
    repo.fail(repo.claimNext(T("10:01"))!.id, "timeout", T("10:01"));
    repo.claimNext(T("10:01"));
    expect(repo.countQueued(T("10:59"))).toEqual({ ready: 1, later: 1 });
    expect(repo.countQueued(T("11:00"))).toEqual({ ready: 2, later: 0 });
  });
});
