import { beforeEach, describe, expect, it } from "vitest";
import { contentHash, type Content } from "../contexts/tracking/domain/content.ts";
import { SqliteTrackingRepository } from "../contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { SettingQueuePauseStore } from "../contexts/translation/infrastructure/setting-queue-pause-store.ts";
import { SqliteTranslationJobRepository } from "../contexts/translation/infrastructure/sqlite-translation-job-repository.ts";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteSettingStore } from "../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { QueueQuery } from "./queue.ts";

const T = (hm: string) => `2026-12-01T${hm}:00.000Z`;
const issue = (id: string, number: number) => ({
  id, projectId: "p", ghUpdatedAt: T("03:00"), closed: false, contentsLoaded: true, repo: "acme/web", number, url: `https://x/${id}`, assignees: [],
});
const title = (issueId: string, text: string): Content => ({
  id: `title:${issueId}`, kind: "title", ghId: null, author: null, text, hash: contentHash(text), ghCreatedAt: null, ghUpdatedAt: T("03:00"), mentions: [],
});

let tracking: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let pause: SettingQueuePauseStore;
let query: QueueQuery;
/** (116) Tên tài khoản giả: id 7 = "mem1", id 1 = "fake-user"; id khác = tài khoản không còn. */
const NAMES = new Map([[7, "mem1"], [1, "fake-user"]]);
const accountNames = { usernamesOf: (ids: readonly number[]) => new Map([...NAMES].filter(([id]) => ids.includes(id))) };
beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  tracking = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  pause = new SettingQueuePauseStore(new SqliteSettingStore(db));
  query = new QueueQuery({ tracking, jobs, pause, unitOfWork: new SqliteUnitOfWork(db), retryMaxAttempts: 3, accountNames });
  tracking.ensureProject({ id: "p", owner: "o", ownerType: "org", number: 1 });
  tracking.setProjectTitle("p", "Board");
  for (const [id, n] of [["A", 12], ["D", 13], ["F", 15], ["G", 16]] as const) {
    tracking.saveIssue(issue(id, n));
    tracking.upsertContents(id, [title(id, `題名${id}`)]);
  }
});
const enqueue = (id: string, reason: "new_issue" | "new_comment" | "edited", at: string, contentIds = [`title:${id}`]) =>
  jobs.enqueue({ projectId: "p", issueId: id, contentIds, reason, occurredAt: at });

describe("QueueQuery (006b)", () => {
  it("rỗng", () => {
    expect(query.get()).toEqual({ paused: false, running: [], waiting: [], failed: [], held: 0 });
  });

  it("ba nhóm, thứ tự worker sẽ lấy, trường của hàng", () => {
    enqueue("G", "new_issue", T("03:01"));
    enqueue("F", "new_issue", T("03:02"));
    enqueue("A", "new_issue", T("03:03"));
    enqueue("D", "edited", T("03:04"));
    const g = jobs.claimNext(T("03:05"))!; // G
    jobs.fail(g.id, "input_too_large", T("03:06"));
    const f = jobs.claimNext(T("03:07"))!; // F
    jobs.reschedule(f.id, { attempts: 1, nextAttemptAt: T("04:00"), lastError: "timeout" }, T("03:07"));
    jobs.claimNext(T("03:09")); // A (F chưa tới giờ)
    const view = query.get();
    expect(view.paused).toBe(false);
    expect(view.running.map((r) => [r.issueId, r.state, r.startedAt, r.cancelling])).toEqual([["A", "running", T("03:09"), false]]);
    expect(view.waiting.map((r) => r.issueId)).toEqual(["F", "D"]);
    expect(view.waiting[0]).toMatchObject({ state: "waiting", lastError: "timeout", nextAttemptAt: T("04:00"), attempts: 1, maxAttempts: 3, reason: "new_issue", itemCount: 1 });
    expect(view.waiting[1]).toMatchObject({ lastError: null, nextAttemptAt: null, reason: "edited" });
    expect(view.failed).toHaveLength(1);
    expect(view.failed[0]).toMatchObject({
      jobId: g.id, issueId: "G", state: "failed", lastError: "input_too_large", repo: "acme/web", number: 16, projectTitle: "Board", titleSource: "題名G", titleTranslation: null, nextAttemptAt: null,
    });
  });

  it("reason mạnh nhất; titleTranslation khi đã có bản dịch; cancelling khi job running có cancelRequestedAt; paused theo cờ", () => {
    enqueue("A", "new_comment", T("03:01"), ["comment:c1"]);
    enqueue("A", "edited", T("03:02"));
    expect(query.get().waiting[0]).toMatchObject({ reason: "new_comment", itemCount: 2 });
    jobs.complete(jobs.claimNext(T("03:03"))!.id, [{ contentId: "title:A", issueId: "A", sourceHash: contentHash("題名A"), text: "[vi] 題名A", model: "m", translatedAt: T("03:04") }]);
    enqueue("A", "edited", T("03:05"));
    jobs.claimNext(T("03:06"));
    jobs.cancelForIssue("A", T("03:07"));
    pause.setPaused(true);
    const view = query.get();
    expect(view.paused).toBe(true);
    expect(view.running[0]).toMatchObject({ issueId: "A", cancelling: true, titleTranslation: { text: "[vi] 題名A", stale: false } });
  });

  it("116 AC-19: người yêu cầu { userId, name, keyRule } | null và nguồn key của lần chạy gần nhất; tài khoản không còn → name null", () => {
    enqueue("G", "new_issue", T("03:01")); // poll: không người yêu cầu
    jobs.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: T("03:02"), requester: { userId: 7, keyRule: "requester" } });
    jobs.requestTranslation({ projectId: "p", issueId: "D", contentIds: ["title:D"], occurredAt: T("03:03"), requester: { userId: 1, keyRule: "app" } });
    jobs.requestTranslation({ projectId: "p", issueId: "F", contentIds: ["title:F"], occurredAt: T("03:04"), requester: { userId: 99, keyRule: "requester" } });
    const running = jobs.claimNext(T("03:05"))!; // A (priority 2, sớm nhất)
    expect(running.issueId).toBe("A");
    jobs.recordKeySource(running.id, "user");
    const view = query.get();
    expect(view.running[0]).toMatchObject({ issueId: "A", requester: { userId: 7, name: "mem1", keyRule: "requester" }, keySource: "user" });
    const byIssue = new Map(view.waiting.map((r) => [r.issueId, r]));
    expect(byIssue.get("D")).toMatchObject({ requester: { userId: 1, name: "fake-user", keyRule: "app" }, keySource: null });
    expect(byIssue.get("F")).toMatchObject({ requester: { userId: 99, name: null, keyRule: "requester" }, keySource: null });
    expect(byIssue.get("G")).toMatchObject({ requester: null, keySource: null });
  });
});
