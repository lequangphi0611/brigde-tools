import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { FakeTranslator, TranslationFailure, type TranslationRequest, type TranslationResult, type Translator } from "@app/core-translate";
import type { TranslationReady } from "../../../shared/events/translation-events.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { IssueContentReader, IssueContentView } from "../../translation/application/issue-content-reader.port.ts";
import { TranslationWorker } from "../../translation/application/translation-worker.ts";
import { DEFAULT_RETRY_POLICY } from "../../translation/domain/retry-decision.ts";
import { SqliteTranslationJobRepository } from "../../translation/infrastructure/sqlite-translation-job-repository.ts";
import { SqliteToastRepository } from "../infrastructure/sqlite-toast-repository.ts";
import { RecordToastOnTranslationReady } from "./record-toast-on-translation-ready.ts";

const ready = (issueId: string, ...reasons: Array<"new_issue" | "new_comment" | "edited">): TranslationReady => ({
  type: "TranslationReady",
  projectId: "p",
  issueId,
  contents: reasons.map((reason, n) => ({ contentId: `c${n}`, reason })),
  occurredAt: "2026-11-20T10:00:00.000Z",
});

let db: Database;
let toasts: SqliteToastRepository;
let uow: SqliteUnitOfWork;
let bus: InProcessEventBus;
let clock: ControllableClock;
const rows = () => db.raw.prepare("SELECT issue_id, kind, status FROM toast ORDER BY id").all();

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  toasts = new SqliteToastRepository(db);
  uow = new SqliteUnitOfWork(db);
  clock = new ControllableClock();
  bus = new InProcessEventBus();
  bus.subscribe("TranslationReady", new RecordToastOnTranslationReady(toasts, clock).handle);
});
afterEach(() => db.close());

describe("AC-8 ghi nhận idempotent", () => {
  it("hai TranslationReady(new_issue) của cùng issue (hai job) -> một hàng pending", () => {
    uow.run(() => bus.publish([ready("X", "new_issue")]));
    uow.run(() => bus.publish([ready("X", "new_issue", "edited")]));
    expect(rows()).toEqual([{ issue_id: "X", kind: "new_issue", status: "pending" }]);
  });

  it("không phải new_issue: không ghi gì", () => {
    uow.run(() => bus.publish([ready("X", "new_comment"), ready("X", "edited"), ready("X")]));
    expect(rows()).toEqual([]);
  });

  it("ghi createdAt theo Clock", () => {
    clock.set("2026-11-20T10:00:00.000Z");
    uow.run(() => bus.publish([ready("X", "new_issue")]));
    expect(toasts.get(1)?.createdAt).toBe("2026-11-20T10:00:00.000Z");
  });

  it("transaction chứa publish bị rollback (handler sau ném lỗi) -> không có hàng toast", () => {
    bus.subscribe("TranslationReady", () => {
      throw new Error("handler sau lỗi");
    });
    expect(() => uow.run(() => bus.publish([ready("X", "new_issue")]))).toThrow("handler sau lỗi");
    expect(rows()).toEqual([]);
  });
});

/** Worker dịch thật (bus + UoW thật), reader giả. */
describe("AC-8 cùng transaction với worker dịch", () => {
  const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
  const reader: IssueContentReader = {
    read(issueId, contentIds): IssueContentView | undefined {
      const wanted = new Set(contentIds);
      const all = [
        { contentId: `title:${issueId}`, kind: "title" as const, text: "題名", hash: sha("題名"), createdAt: null },
        { contentId: `body:${issueId}`, kind: "body" as const, text: "本文", hash: sha("本文"), createdAt: null },
      ];
      return { closed: false, listening: true, title: "題名", contents: all.filter((c) => wanted.has(c.contentId)) };
    },
    readAll: () => undefined,
    isInScope: () => true,
  };
  const failures: Error[] = [];
  const translator: Translator = {
    async translate(request: TranslationRequest): Promise<TranslationResult> {
      const failure = failures.shift();
      if (failure) throw failure;
      return new FakeTranslator().translate(request);
    },
  };
  let jobs: SqliteTranslationJobRepository;
  let worker: TranslationWorker;
  beforeEach(() => {
    failures.length = 0;
    clock.set("2026-11-20T10:00:00.000Z");
    jobs = new SqliteTranslationJobRepository(db);
    worker = new TranslationWorker({
      repository: jobs, reader, engines: { select: () => ({ provider: "claude-cli", translator, keySource: "cli" }) }, unitOfWork: uow, publisher: bus, clock, concurrency: () => 1,
      policy: { ...DEFAULT_RETRY_POLICY, maxAttempts: 1 }, log: () => {}, classifyStorageError: classifyStorageFailure, elapsedClock: () => 0,
    });
  });
  const enqueue = (issueId: string, contentIds: string[], reason: "new_issue" | "edited") =>
    jobs.enqueue({ projectId: "p", issueId, contentIds, reason, occurredAt: clock.now().toISOString() });

  it("issue mới dịch xong -> một hàng pending; job được xoá cùng transaction", async () => {
    enqueue("X", ["title:X", "body:X"], "new_issue");
    await worker.drain();
    expect(rows()).toEqual([{ issue_id: "X", kind: "new_issue", status: "pending" }]);
    expect(jobs.list()).toEqual([]);
  });

  it("job new_issue lỗi hẳn -> không hàng; mở lại bởi edited (giữ reason new_issue) rồi dịch xong -> đúng một hàng", async () => {
    enqueue("Y", ["title:Y", "body:Y"], "new_issue");
    failures.push(new TranslationFailure("bad_output"));
    await worker.drain();
    expect(rows()).toEqual([]);
    enqueue("Y", ["body:Y"], "edited");
    await worker.drain();
    expect(rows()).toEqual([{ issue_id: "Y", kind: "new_issue", status: "pending" }]);
    enqueue("Y", ["body:Y"], "edited");
    await worker.drain();
    expect(rows()).toHaveLength(1);
  });

  it("issue chỉ edited/new_comment dịch xong -> không toast", async () => {
    enqueue("Z", ["body:Z"], "edited");
    await worker.drain();
    expect(rows()).toEqual([]);
  });
});
