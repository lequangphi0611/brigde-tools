import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CachingTranslator, FakeTranslator, TranslationFailure, type TranslationRequest, type TranslationResult, type Translator } from "@app/core-translate";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { DEFAULT_RETRY_POLICY, type RetryPolicy } from "../domain/retry-decision.ts";
import { cliConcurrency } from "../infrastructure/cli-concurrency.ts";
import { SqliteTranslationCache } from "../infrastructure/sqlite-translation-cache.ts";
import { SqliteTranslationJobRepository } from "../infrastructure/sqlite-translation-job-repository.ts";
import type { EngineRunRecordStore } from "./engine-run-record-store.port.ts";
import type { EngineRunRecord } from "../domain/engine-run-record.ts";
import type { ContentKind, IssueContentReader, IssueContentSnapshot, IssueContentView, ReadContent } from "./issue-content-reader.port.ts";
import type { ContentChange } from "./translation-job-repository.port.ts";
import { TranslationWorker } from "./translation-worker.ts";
import type { SelectedTranslationEngine } from "./translation-engine-selector.port.ts";
import type { TranslationProviderId } from "../domain/translation-provider.ts";
import type { TranslationRequester } from "../domain/translation-job.ts";
import { CancelIssueTranslation } from "./cancel-issue-translation.ts";
import { PurgeTranslationsOnProjectRemoved } from "./purge-translations-on-project-removed.ts";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const iso = (hm: string, sec = "00") => `2026-11-20T${hm}:${sec}.000Z`;

/** Reader giả: nội dung theo issue, sửa được giữa các lần chạy. */
class FakeReader implements IssueContentReader {
  issues = new Map<string, { closed: boolean; listening: boolean; contents: ReadContent[] }>();
  set(issueId: string, contents: Array<[string, ContentKind, string]>, closed = false, listening = true) {
    this.issues.set(issueId, {
      closed,
      listening,
      contents: contents.map(([contentId, kind, text], i) => ({ contentId, kind, text, hash: sha(text), createdAt: kind === "comment" ? `2026-11-20T09:0${i}:00Z` : null })),
    });
  }
  read(issueId: string, contentIds: readonly string[]): IssueContentView | undefined {
    const issue = this.issues.get(issueId);
    if (!issue) return undefined;
    const wanted = new Set(contentIds);
    return { closed: issue.closed, listening: issue.listening, title: issue.contents.find((c) => c.kind === "title")?.text ?? null, contents: issue.contents.filter((c) => wanted.has(c.contentId)) };
  }
  isInScope(issueId: string): boolean {
    return this.issues.has(issueId);
  }
  readAll(issueId: string): IssueContentSnapshot | undefined {
    const issue = this.issues.get(issueId);
    return issue && { projectId: "p", closed: issue.closed, listening: issue.listening, title: issue.contents.find((c) => c.kind === "title")?.text ?? null, contents: issue.contents };
  }
}

/** Translator điều khiển được: ghi lại lời gọi, nạp lỗi, giữ lời gọi tới khi test cho phép. */
class Probe implements Translator {
  calls: TranslationRequest[] = [];
  failures: Error[] = [];
  alwaysFail: Error | null = null;
  outputTokens: number | undefined;
  hold = false;
  pending: Array<{ release: () => void; fail: (e: Error) => void }> = [];
  active = 0;
  maxActive = 0;
  private readonly inner = new FakeTranslator();
  async translate(request: TranslationRequest): Promise<TranslationResult> {
    this.calls.push(request);
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    try {
      if (this.hold) await new Promise<void>((resolve, reject) => this.pending.push({ release: resolve, fail: reject }));
      const failure = this.alwaysFail ?? this.failures.shift();
      if (failure) throw failure;
      const result = await this.inner.translate(request);
      return this.outputTokens === undefined ? result : { ...result, outputTokens: this.outputTokens };
    } finally {
      this.active--;
    }
  }
}

class MemoryEngineRuns implements EngineRunRecordStore {
  value: EngineRunRecord | null = null;
  writes: EngineRunRecord[] = [];
  fail = false;
  last() {
    return this.value;
  }
  record(r: EngineRunRecord) {
    if (this.fail) throw new Error("db hỏng");
    this.value = r;
    this.writes.push(r);
  }
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

class Env {
  dir = mkdtempSync(path.join(tmpdir(), "ghit-worker-"));
  db!: Database;
  repo!: SqliteTranslationJobRepository;
  clock = new ControllableClock();
  reader = new FakeReader();
  probe = new Probe();
  bus = new RecordingEventBus();
  logs: string[] = [];
  engineRuns = new MemoryEngineRuns();
  paused = false;
  signals: Array<readonly string[]> = [];
  /** (222) Thời gian chờ (giây) mà worker báo mỗi khi một job tới lượt. */
  waits: number[] = [];
  concurrency = 2;
  concurrencyFn: (() => number) | null = null;
  logHook: ((line: string) => void) | null = null;
  /** Hẹn giờ giả: ghi delay, test tự kích. */
  timers: Array<{ fn: () => void; delayMs: number; cancelled: boolean }> = [];
  get liveTimers() {
    return this.timers.filter((t) => !t.cancelled);
  }
  get lastDelay() {
    return this.liveTimers.at(-1)?.delayMs;
  }
  fire() {
    const t = this.liveTimers.at(-1)!;
    t.cancelled = true;
    t.fn();
  }
  policy: RetryPolicy = DEFAULT_RETRY_POLICY;
  worker!: TranslationWorker;
  cache!: CachingTranslator;
  /** (071) Provider mà bộ chọn engine trả cho lần chạy kế tiếp; `selectOverride` thay hẳn kết quả. */
  provider: TranslationProviderId = "claude-cli";
  selects: TranslationProviderId[] = [];
  /** (116) Người yêu cầu mà worker đưa cho `select()` mỗi lần chạy. */
  selectedFor: Array<TranslationRequester | null> = [];
  selectOverride: (() => SelectedTranslationEngine) | null = null;
  constructor(file?: string) {
    this.open(file);
    this.clock.set(iso("10:00"));
  }
  open(file?: string) {
    this.db = openAppStorage({ path: file ?? ":memory:" });
    this.repo = new SqliteTranslationJobRepository(this.db);
    this.cache = new CachingTranslator({
      inner: this.probe,
      cache: new SqliteTranslationCache(this.db, this.clock),
      engineVersion: () => ({ promptVersion: "t/1", configuredModel: "" }),
    });
    this.worker = new TranslationWorker({
      repository: this.repo, reader: this.reader, engines: {
        select: (requester) => {
          this.selectedFor.push(requester);
          const engine = this.selectOverride
            ? this.selectOverride()
            : { provider: this.provider, translator: this.cache, keySource: this.provider === "claude-cli" ? ("cli" as const) : ("app" as const) };
          this.selects.push(engine.provider);
          return engine;
        },
      }, unitOfWork: new SqliteUnitOfWork(this.db), publisher: this.bus,
      clock: this.clock, concurrency: () => (this.concurrencyFn ? this.concurrencyFn() : this.concurrency), policy: this.policy, log: (l) => {
        this.logs.push(l);
        this.logHook?.(l);
      },
      engineRuns: this.engineRuns, classifyStorageError: classifyStorageFailure, elapsedClock: () => 0,
      signals: { signal: (topics) => void this.signals.push([...topics]) },
      pause: { isPaused: () => this.paused, setPaused: (p) => void (this.paused = p) },
      onJobStarted: (ms) => void this.waits.push(ms / 1000),
      schedule: (fn, delayMs) => {
        const t = { fn, delayMs, cancelled: false };
        this.timers.push(t);
        return () => {
          t.cancelled = true;
        };
      },
    });
  }
  enqueue(issueId: string, contentIds: string[], reason: ContentChange["reason"], at = iso("10:00")) {
    return this.repo.enqueue({ projectId: "p", issueId, contentIds, reason, occurredAt: at });
  }
  withPolicy(policy: RetryPolicy) {
    this.policy = policy;
    this.open();
  }
  sentIssues = () => this.probe.calls.map((c) => c.segments[0]!.id.split(":")[1]);
  cleanup() {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

let env: Env;
beforeEach(() => {
  env = new Env();
});
afterEach(() => env.cleanup());

const setIssueA = () => env.reader.set("A", [["title:A", "title", "題名A"], ["body:A", "body", "本文A"], ["comment:c1", "comment", "コメントA1"]]);

describe("AC-3 thứ tự ưu tiên", () => {
  const setup = () => {
    env.concurrency = 1;
    env.reader.set("X", [["body:X", "body", "本文X"]]);
    env.reader.set("Y", [["comment:y", "comment", "コメントY"]]);
    env.reader.set("Z", [["title:Z", "title", "題名Z"]]);
    env.enqueue("X", ["body:X"], "edited", iso("10:00"));
    env.enqueue("Y", ["comment:y"], "new_comment", iso("10:05"));
    env.enqueue("Z", ["title:Z"], "new_issue", iso("10:06"));
  };
  it("job chỉ edited chạy sau: Y, Z, X", async () => {
    setup();
    await env.worker.drain();
    expect(env.sentIssues()).toEqual(["y", "Z", "X"]);
  });
  it("X nhận thêm mục mới thì priority 1 và chạy trước theo created_at: X, Y, Z", async () => {
    setup();
    env.reader.set("X", [["body:X", "body", "本文X"], ["comment:x", "comment", "コメントX"]]);
    env.enqueue("X", ["comment:x"], "new_comment", iso("10:07"));
    await env.worker.drain();
    expect(env.probe.calls.map((c) => c.segments.map((s) => s.id)[0])).toEqual(["body:X", "comment:y", "title:Z"]);
  });
});

describe("AC-5 tối đa N job cùng lúc", () => {
  const setup3 = () => {
    for (const id of ["A", "B", "C"]) {
      env.reader.set(id, [[`title:${id}`, "title", `題名${id}`]]);
      env.enqueue(id, [`title:${id}`], "new_issue", iso("10:0" + (id.charCodeAt(0) - 64)));
    }
    env.probe.hold = true;
  };
  const releaseAll = async () => {
    for (let i = 0; i < 10; i++) {
      env.probe.pending.splice(0).forEach((p) => p.release());
      await flush();
    }
  };
  it("concurrency 2: hai lời gọi chờ, job thứ ba chỉ bắt đầu khi một cái xong", async () => {
    setup3();
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(2);
    expect(env.repo.counts()).toEqual({ queued: 1, running: 2, failed: 0 });
    env.probe.pending.shift()!.release();
    await flush();
    expect(env.probe.calls).toHaveLength(3);
    expect(env.probe.pending).toHaveLength(2);
    await releaseAll();
    // Job xong trước lần drain (bắt đầu bằng pump) vẫn được tính vào báo cáo; lần drain sau bắt đầu từ 0.
    expect(await env.worker.drain()).toMatchObject({ ok: 3, remaining: 0 });
    expect(await env.worker.drain()).toMatchObject({ ok: 0, remaining: 0 });
    expect(env.probe.maxActive).toBe(2);
    expect(env.repo.list()).toEqual([]);
  });
  it("concurrency 1: không quá một lời gọi", async () => {
    env.concurrency = 1;
    setup3();
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(1);
    await releaseAll();
    await env.worker.drain();
    expect(env.probe.calls).toHaveLength(3);
    expect(env.probe.maxActive).toBe(1);
  });
});

describe("AC-6 một issue không có hai job chạy cùng lúc", () => {
  it("J2 chờ J1 xong rồi chỉ chứa comment:c9", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c9", "comment", "コメント9"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    env.enqueue("A", ["comment:c9"], "new_comment", iso("10:01"));
    env.worker.pump();
    await flush();
    expect(env.probe.calls).toHaveLength(1);
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    await env.worker.drain();
    expect(env.probe.calls.map((c) => c.segments.map((s) => s.id))).toEqual([["title:A"], ["comment:c9"]]);
    expect(env.repo.list()).toEqual([]);
  });
});

describe("AC-7 dịch thành công", () => {
  it("request đúng, content_translation, xoá job, một TranslationReady không chứa text", async () => {
    setIssueA();
    env.enqueue("A", ["title:A", "body:A", "comment:c1"], "new_issue");
    env.clock.set(iso("10:30"));
    const report = await env.worker.drain();
    expect(report).toEqual({ ok: 1, retried: 0, failed: 0, skipped: 0, remaining: 0 });
    expect(env.probe.calls).toHaveLength(1);
    expect(env.probe.calls[0]).toEqual({
      direction: { from: "ja", to: "vi" },
      segments: [{ id: "title:A", text: "題名A" }, { id: "body:A", text: "本文A" }, { id: "comment:c1", text: "コメントA1" }],
      context: { glossary: [] },
    });
    expect(env.repo.getTranslation("body:A")).toEqual({ contentId: "body:A", issueId: "A", sourceHash: sha("本文A"), text: "[vi] 本文A", model: "fake", translatedAt: iso("10:30") });
    expect(env.repo.list()).toEqual([]);
    expect(env.bus.published).toEqual([
      {
        type: "TranslationReady", projectId: "p", issueId: "A", occurredAt: iso("10:30"),
        contents: [{ contentId: "title:A", reason: "new_issue" }, { contentId: "body:A", reason: "new_issue" }, { contentId: "comment:c1", reason: "new_issue" }],
      },
    ]);
    expect(JSON.stringify(env.bus.published)).not.toContain("本文");
    expect(env.logs).toEqual([expect.stringMatching(/^\[translate\] OK job=1 segments=3 chars=\d+ engine=called attempt=1 ms=0 provider=claude-cli requester=- key=cli$/)]);
  });

  it("event handler ném lỗi: không có content_translation; job về queued như lỗi internal, log mã", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.bus.failWhen = () => true;
    const report = await env.worker.drain();
    expect(report).toMatchObject({ ok: 0, retried: 1, remaining: 1 });
    expect(env.repo.getTranslation("title:A")).toBeUndefined();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 1, lastError: "internal", nextAttemptAt: iso("10:01") });
    expect(env.logs).toEqual(["[translate] FAIL internal", "[translate] RETRY job=1 reason=internal attempt=1/3 next=60s ms=0 provider=claude-cli requester=- key=cli"]);
  });

  it("sau lỗi handler, comment mới của issue vẫn được dịch ở lần drain tới giờ", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c2", "comment", "コメント2"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    env.bus.failWhen = () => true;
    await env.worker.drain();
    env.enqueue("A", ["comment:c2"], "new_comment", iso("10:00", "30"));
    env.bus.failWhen = null;
    env.clock.set(iso("10:01"));
    expect(await env.worker.drain()).toMatchObject({ ok: 1, remaining: 0 });
    expect(env.repo.getTranslation("title:A")).toBeDefined();
    expect(env.repo.getTranslation("comment:c2")).toBeDefined();
    expect(env.repo.list()).toEqual([]);
  });

  it("hết lượt sau lỗi handler thì failed", async () => {
    env.withPolicy({ ...DEFAULT_RETRY_POLICY, maxAttempts: 1 });
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.bus.failWhen = () => true;
    expect(await env.worker.drain()).toMatchObject({ failed: 1, remaining: 0 });
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "internal" });
  });

  it("lệnh đưa về queued cũng lỗi: nuốt, log mã, job đứng running tới recover; vòng lặp không dừng", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.bus.failWhen = () => true;
    env.repo.reschedule = () => {
      throw new Error("db hỏng");
    };
    await expect(env.worker.drain()).resolves.toMatchObject({ ok: 0 });
    expect(env.repo.list()[0]).toMatchObject({ status: "running" });
    expect(env.logs).toEqual(["[translate] FAIL internal", "[translate] FAIL internal"]);
  });

  it("reader ném lỗi cũng không để job đứng running", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.reader.read = () => {
      throw new Error("đọc lỗi");
    };
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", lastError: "internal" });
  });
});

describe("AC-8, AC-9", () => {
  it("AC-8 job chỉ có comment mang title gốc làm hint", async () => {
    setIssueA();
    env.enqueue("A", ["comment:c1"], "new_comment");
    await env.worker.drain();
    expect(env.probe.calls[0]).toMatchObject({ segments: [{ id: "comment:c1" }], context: { glossary: [], hint: "題名A" } });
  });
  it("AC-9 text bị sửa khi job đang chờ: dịch bản mới, source_hash theo bản mới", async () => {
    env.reader.set("A", [["body:A", "body", "旧"]]);
    env.enqueue("A", ["body:A"], "edited");
    env.reader.set("A", [["body:A", "body", "新"]]);
    env.enqueue("A", ["body:A"], "edited", iso("10:01"));
    await env.worker.drain();
    expect(env.probe.calls[0]!.segments[0]!.text).toBe("新");
    expect(env.repo.getTranslation("body:A")).toMatchObject({ sourceHash: sha("新"), text: "[vi] 新" });
  });
});

describe("AC-10 giữ nguyên phần giữ nguyên", () => {
  it("comment chỉ code block bằng đúng text gốc; body trả đúng kết quả translator; job chỉ gồm mục như vậy: engine=skipped", async () => {
    const code = "```ts\nconst a = 1\n```";
    const body = "不具合です https://example.com `x` \n";
    env.reader.set("A", [["body:A", "body", body], ["comment:c1", "comment", code]]);
    env.enqueue("A", ["body:A", "comment:c1"], "new_issue");
    await env.worker.drain();
    expect(env.repo.getTranslation("comment:c1")!.text).toBe(code);
    expect(env.repo.getTranslation("body:A")!.text).toBe(`[vi] ${body}`);

    env.reader.set("B", [["comment:c1b", "comment", code]]);
    env.enqueue("B", ["comment:c1b"], "new_comment");
    env.bus.published.length = 0;
    const calls = env.probe.calls.length;
    await env.worker.drain();
    expect(env.probe.calls.length).toBe(calls);
    expect(env.logs.at(-1)).toMatch(/engine=skipped/);
    expect(env.repo.getTranslation("comment:c1b")).toMatchObject({ text: code, model: null });
    expect(env.bus.published).toHaveLength(1);
  });
});

describe("AC-11 thử lại có giới hạn", () => {
  it("timeout → 10:01:00, chưa tới giờ không gọi, process_failed → 10:03:00, rồi thành công", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures = [new TranslationFailure("timeout")];
    expect(await env.worker.drain()).toMatchObject({ retried: 1, remaining: 1 });
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 1, lastError: "timeout", nextAttemptAt: iso("10:01") });
    expect(env.logs.at(-1)).toBe("[translate] RETRY job=1 reason=timeout attempt=1/3 next=60s ms=0 provider=claude-cli requester=- key=cli");

    env.clock.set(iso("10:00", "59"));
    await env.worker.drain();
    expect(env.probe.calls).toHaveLength(1);

    env.clock.set(iso("10:01"));
    env.probe.failures = [new TranslationFailure("process_failed")];
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ attempts: 2, nextAttemptAt: iso("10:03"), lastError: "process_failed" });

    env.clock.set(iso("10:03"));
    expect(await env.worker.drain()).toMatchObject({ ok: 1, remaining: 0 });
    expect(env.repo.getTranslation("title:A")).toBeDefined();
    expect(env.repo.list()).toEqual([]);
  });
});

describe("AC-12, AC-13, AC-15", () => {
  it("AC-12 hết lượt thì failed, không tự chạy lại, không kết quả, không event", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.alwaysFail = new TranslationFailure("bad_output");
    for (let i = 0; i < 3; i++) {
      await env.worker.drain();
      const job = env.repo.list()[0]!;
      if (job.nextAttemptAt) env.clock.set(job.nextAttemptAt);
    }
    expect(env.probe.calls).toHaveLength(3);
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", attempts: 3, lastError: "bad_output" });
    expect(env.logs.at(-1)).toBe("[translate] FAIL job=1 reason=bad_output attempt=3/3 ms=0 provider=claude-cli requester=- key=cli");
    env.clock.set("2026-11-21T10:00:00.000Z");
    expect(await env.worker.drain()).toMatchObject({ ok: 0, remaining: 0 });
    expect(env.probe.calls).toHaveLength(3);
    expect(env.repo.getTranslation("title:A")).toBeUndefined();
    expect(env.bus.published).toEqual([]);
  });
  it("AC-13 input_too_large failed ngay, không hẹn thử lại", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures = [new TranslationFailure("input_too_large")];
    expect(await env.worker.drain()).toMatchObject({ failed: 1, remaining: 0 });
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", attempts: 1, nextAttemptAt: null, lastError: "input_too_large" });
  });
  it("121 AC-7: output_too_large failed ngay ở lần 1, không hẹn thử lại, log FAIL, lần gọi cuối ghi outcome", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures = [new TranslationFailure("output_too_large")];
    expect(await env.worker.drain()).toMatchObject({ failed: 1, remaining: 0 });
    expect(env.probe.calls).toHaveLength(1);
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", attempts: 1, nextAttemptAt: null, lastError: "output_too_large" });
    expect(env.logs.at(-1)).toBe("[translate] FAIL job=1 reason=output_too_large attempt=1/3 ms=0 provider=claude-cli requester=- key=cli");
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "output_too_large", provider: "claude-cli", keySource: "cli" });
  });
  it("121 AC-9: dòng OK có outTokens= khi translator báo, không có khi vắng", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.outputTokens = 27311;
    await env.worker.drain();
    expect(env.logs.at(-1)).toMatch(/^\[translate\] OK job=1 segments=1 chars=\d+ engine=called attempt=1 ms=0 outTokens=27311 provider=claude-cli requester=- key=cli$/);
  });
  it("AC-15 lỗi thường là internal, tính một lần thử", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures = [new Error("boom: 題名A")];
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 1, lastError: "internal" });
    expect(env.logs.join("\n")).not.toContain("boom");
  });
});

describe("AC-14 not_configured", () => {
  it("chờ retryMaxDelaySec, không tính lần thử, không bao giờ failed; rồi thành công", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.alwaysFail = new TranslationFailure("not_configured");
    for (let i = 0; i < 5; i++) {
      await env.worker.drain();
      env.clock.set(env.repo.list()[0]!.nextAttemptAt!);
    }
    env.clock.set(iso("12:00"));
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 0, lastError: "not_configured", nextAttemptAt: iso("12:30") });
    expect(env.logs.at(-1)).toBe("[translate] WAIT job=1 reason=not_configured next=1800s provider=claude-cli requester=- key=cli");
    env.probe.alwaysFail = null;
    env.clock.set(iso("12:30"));
    expect(await env.worker.drain()).toMatchObject({ ok: 1 });
    expect(env.repo.list()).toEqual([]);
  });
});

describe("AC-16 thay đổi mới mở lại job lỗi", () => {
  it("translator nhận cả mục lỗi cũ và mục mới", async () => {
    env.withPolicy({ ...DEFAULT_RETRY_POLICY, maxAttempts: 1 });
    env.reader.set("A", [["body:A", "body", "本文A"], ["comment:c5", "comment", "コメント5"]]);
    env.enqueue("A", ["body:A"], "edited");
    env.probe.failures = [new TranslationFailure("bad_output")];
    await env.worker.drain();
    env.enqueue("A", ["comment:c5"], "new_comment", iso("10:05"));
    expect(env.repo.list()).toHaveLength(1);
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 0 });
    await env.worker.drain();
    expect(env.probe.calls[1]!.segments.map((s) => s.id)).toEqual(["body:A", "comment:c5"]);
  });
});

describe("AC-16 (sửa sau review) job input_too_large", () => {
  it("mục quá dài không đi theo thay đổi mới: translator chỉ nhận mục mới", async () => {
    env.reader.set("A", [["body:A", "body", "本文A"], ["comment:c5", "comment", "コメント5"]]);
    env.enqueue("A", ["body:A"], "edited");
    env.probe.failures = [new TranslationFailure("input_too_large")];
    await env.worker.drain();
    env.enqueue("A", ["comment:c5"], "new_comment", iso("10:05"));
    await env.worker.drain();
    expect(env.probe.calls[1]!.segments.map((s) => s.id)).toEqual(["comment:c5"]);
  });
  it("AC-17: job input_too_large hết lượt trong khi job queued tạo lúc đang dịch: job queued giữ nguyên", async () => {
    env.reader.set("A", [["body:A", "body", "本文A"], ["comment:c2", "comment", "コメント2"]]);
    env.enqueue("A", ["body:A"], "edited");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    env.enqueue("A", ["comment:c2"], "new_comment", iso("10:00"));
    env.probe.pending.shift()!.fail(new TranslationFailure("input_too_large"));
    await flush();
    const jobs = env.repo.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.items.map((i) => i.contentId)).toEqual(["comment:c2"]);
    env.probe.hold = false;
    env.probe.pending.splice(0).forEach((p) => p.release());
    await env.worker.drain();
    expect(env.repo.counts()).toEqual({ queued: 0, running: 0, failed: 0 });
  });
});

describe("AC-17 gộp với job tạo lúc đang dịch", () => {
  /** Thả mọi lời gọi còn giữ và chờ worker xong, để không còn promise treo sau test. */
  const finish = async () => {
    env.probe.hold = false;
    for (let i = 0; i < 5; i++) {
      env.probe.pending.splice(0).forEach((p) => p.release());
      await flush();
    }
    await env.worker.drain();
  };
  const setup = async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c1", "comment", "コメント1"], ["comment:c2", "comment", "コメント2"]]);
    env.enqueue("A", ["comment:c1"], "new_comment");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    env.enqueue("A", ["comment:c2"], "new_comment", iso("10:00"));
  };
  it("J1 lỗi tạm thời: còn một job queued chứa cả hai mục, attempts 1, theo backoff", async () => {
    await setup();
    env.probe.pending.shift()!.fail(new TranslationFailure("timeout"));
    await flush();
    const jobs = env.repo.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: iso("10:01") });
    expect(jobs[0]!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c2"]);
    await finish();
  });
  it("J1 hết lượt: một job queued chứa cả hai, không còn failed", async () => {
    env.withPolicy({ ...DEFAULT_RETRY_POLICY, maxAttempts: 1 });
    await setup();
    env.probe.pending.shift()!.fail(new TranslationFailure("bad_output"));
    await flush();
    const jobs = env.repo.list();
    expect(jobs).toHaveLength(1);
    // Job gộp chạy được ngay nên worker lấy lại luôn (running); điều cần khoá là không còn job failed.
    expect(jobs[0]).toMatchObject({ status: "running" });
    expect(jobs[0]!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c2"]);
    expect(env.repo.counts().failed).toBe(0);
    await finish();
  });
});

describe("AC-18 khôi phục sau khi khởi động lại", () => {
  it("running → queued giữ attempts, log START, chạy hết; gộp với job queued cùng issue", async () => {
    const file = path.join(env.dir, "app.db");
    env.db.close();
    env.open(file);
    env.reader.set("A", [["comment:c1", "comment", "コメント1"], ["comment:c3", "comment", "コメント3"]]);
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.enqueue("A", ["comment:c1"], "new_comment");
    env.enqueue("B", ["title:B"], "new_issue", iso("10:01"));
    env.repo.claimNext(iso("10:02")); // J1 của A running, attempts 1
    env.enqueue("A", ["comment:c3"], "new_comment", iso("10:03")); // J3 queued của A
    env.db.close();

    env.open(file);
    env.worker.recover();
    expect(env.logs).toEqual(["[queue] START recovered=1 queued=2 failed=0"]);
    const jobs = env.repo.list();
    expect(jobs.find((j) => j.issueId === "A")).toMatchObject({ status: "queued", attempts: 1, nextAttemptAt: null });
    expect(jobs.filter((j) => j.issueId === "A")).toHaveLength(1);
    expect(jobs.find((j) => j.issueId === "A")!.items.map((i) => i.contentId).sort()).toEqual(["comment:c1", "comment:c3"]);
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
    expect(env.repo.getTranslation("comment:c1")).toBeDefined();
    expect(env.repo.getTranslation("title:B")).toBeDefined();
    env.db.close();
  });
});

describe("AC-18 (bổ sung sau review) recover xét maxAttempts", () => {
  it("job running đã dùng hết lượt → failed internal, không được lấy lại", () => {
    env.enqueue("C", ["title:C"], "new_issue");
    env.db.raw.prepare("UPDATE job SET status = 'running', attempts = 3").run();
    env.worker.recover();
    expect(env.logs).toEqual(["[queue] START recovered=1 queued=0 failed=1"]);
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "internal" });
  });
});

describe("nit review", () => {
  it("drain gọi chồng trả về cùng một lần chạy, không reset số đếm", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    const [r1, r2] = await Promise.all([env.worker.drain(), env.worker.drain()]);
    expect(r1).toEqual(r2);
    expect(r1.ok).toBe(1);
  });
  it("concurrency() ném lỗi thì dùng 2, không làm pump reject", async () => {
    env.concurrencyFn = () => {
      throw new Error("config");
    };
    env.open();
    for (const id of ["A", "B", "C"]) {
      env.reader.set(id, [[`title:${id}`, "title", `題名${id}`]]);
      env.enqueue(id, [`title:${id}`], "new_issue", iso("10:0" + (id.charCodeAt(0) - 64)));
    }
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(2);
    env.probe.hold = false;
    env.probe.pending.splice(0).forEach((p) => p.release());
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
  });
  it("policy có delay 0 bị từ chối ở constructor", () => {
    expect(() => env.withPolicy({ maxAttempts: 3, retryBaseDelaySec: 0, retryMaxDelaySec: 60 })).toThrow();
    expect(() => env.withPolicy({ maxAttempts: 3, retryBaseDelaySec: 10, retryMaxDelaySec: 0 })).toThrow();
  });
});

describe("AC-19 bản dịch đã có trong cache", () => {
  it("không gọi engine, vẫn ghi content_translation, engine=skipped", async () => {
    setIssueA();
    await env.cache.translate({ direction: { from: "ja", to: "vi" }, segments: [{ id: "title:A", text: "題名A" }], context: { glossary: [] } });
    env.probe.calls.length = 0;
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.probe.calls).toHaveLength(0);
    expect(env.repo.getTranslation("title:A")).toMatchObject({ text: "[vi] 題名A", model: null });
    expect(env.logs.at(-1)).toMatch(/engine=skipped/);
  });
});

describe("AC-20, AC-21", () => {
  it("AC-20 issue đóng: bỏ job, không gọi, không event, log SKIP", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"]], true);
    env.enqueue("A", ["title:A"], "new_issue");
    expect(await env.worker.drain()).toEqual({ ok: 0, retried: 0, failed: 0, skipped: 1, remaining: 0 });
    expect(env.probe.calls).toHaveLength(0);
    expect(env.repo.list()).toEqual([]);
    expect(env.bus.published).toEqual([]);
    expect(env.logs).toEqual(["[translate] SKIP job=1 reason=closed requester=-"]);
  });
  it("011 AC-12 issue đóng: chỉ mục requested được dịch, mục khác bị bỏ; event mang reason requested", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c1", "comment", "コメント"], ["body:A", "body", "本文A"]], true);
    env.enqueue("A", ["comment:c1"], "new_comment");
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A", "body:A"], occurredAt: iso("10:00"), requester: { userId: 1, keyRule: "app" } });
    expect(await env.worker.drain()).toMatchObject({ ok: 1, skipped: 0 });
    expect(env.probe.calls[0]!.segments.map((s) => s.id)).toEqual(["title:A", "body:A"]);
    expect(env.repo.getTranslation("comment:c1")).toBeUndefined();
    expect(env.bus.published[0]).toMatchObject({ contents: [{ contentId: "title:A", reason: "requested" }, { contentId: "body:A", reason: "requested" }] });
    expect(env.repo.list()).toEqual([]);
  });
  it("011 AC-12 issue đóng, job không có mục requested: bỏ như cũ; issue mở: dịch đủ requested và new_comment", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c1", "comment", "コメント"]]);
    env.enqueue("A", ["comment:c1"], "new_comment");
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: iso("10:00"), requester: { userId: 1, keyRule: "app" } });
    await env.worker.drain();
    expect(env.probe.calls[0]!.segments.map((s) => s.id).sort()).toEqual(["comment:c1", "title:A"]);
    expect(env.bus.published[0]).toMatchObject({ contents: expect.arrayContaining([{ contentId: "comment:c1", reason: "new_comment" }, { contentId: "title:A", reason: "requested" }]) });
  });
  it("011 Dịch lại job failed của issue mới (body rỗng không được chọn): TranslationReady không có new_issue/new_comment → không toast", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["body:A", "body", ""]]);
    env.enqueue("A", ["title:A", "body:A"], "new_issue");
    env.repo.fail(env.repo.claimNext(iso("09:00"))!.id, "process_failed", iso("09:00"));
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["title:A"], occurredAt: iso("10:00"), requester: { userId: 1, keyRule: "app" } });
    await env.worker.drain();
    const reasons = (env.bus.published[0] as unknown as { contents: Array<{ reason: string }> }).contents.map((c) => c.reason);
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.every((r) => r === "requested")).toBe(true);
  });
  it("AC-21 mục không còn bị bỏ; không còn mục nào thì xoá job", async () => {
    env.reader.set("A", [["body:A", "body", "本文A"]]);
    env.enqueue("A", ["comment:cX", "body:A"], "new_comment");
    await env.worker.drain();
    expect(env.probe.calls[0]!.segments.map((s) => s.id)).toEqual(["body:A"]);
    expect(env.bus.published[0]).toMatchObject({ contents: [{ contentId: "body:A", reason: "new_comment" }] });

    env.enqueue("A", ["comment:cY"], "new_comment", iso("10:05"));
    const calls = env.probe.calls.length;
    env.bus.published.length = 0;
    expect(await env.worker.drain()).toMatchObject({ skipped: 1, remaining: 0 });
    expect(env.probe.calls).toHaveLength(calls);
    expect(env.repo.list()).toEqual([]);
    expect(env.bus.published).toEqual([]);
  });
  it("issue không còn trong Tracking cũng bỏ job", async () => {
    env.enqueue("Q", ["title:Q"], "new_issue");
    expect(await env.worker.drain()).toMatchObject({ skipped: 1, remaining: 0 });
  });
});

describe("AC-23 log không chứa dữ liệu", () => {
  it("mọi dòng chỉ có mã và số, dù title/text có chuỗi đánh dấu", async () => {
    env.reader.set("OWNER-NODE-SECRET", [["title:OWNER-NODE-SECRET", "title", "TITLE-SECRET"], ["comment:cSECRET", "comment", "TEXT-SECRET 本文"]]);
    env.enqueue("OWNER-NODE-SECRET", ["title:OWNER-NODE-SECRET", "comment:cSECRET"], "new_issue");
    env.probe.failures = [new TranslationFailure("timeout", "TEXT-SECRET")];
    await env.worker.drain();
    env.clock.set(iso("10:01"));
    await env.worker.drain();
    expect(env.logs.length).toBe(2);
    expect(env.logs.join("\n")).not.toMatch(/SECRET/);
  });
});

describe("006c AC-3 chính sách thử lại phải là số nguyên", () => {
  it("2.5 / 0.5 / 1.5 bị từ chối; { 3, 60, 1800 } dựng được", () => {
    expect(() => env.withPolicy({ maxAttempts: 2.5, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 })).toThrow();
    expect(() => env.withPolicy({ maxAttempts: 3, retryBaseDelaySec: 0.5, retryMaxDelaySec: 1800 })).toThrow();
    expect(() => env.withPolicy({ maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1.5 })).toThrow();
    expect(() => env.withPolicy({ maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 })).not.toThrow();
  });
});

describe("006c AC-4 lỗi sau khi job đã xử lý không đổi DB", () => {
  const throwOn = (prefix: string) => {
    env.logHook = (l) => {
      if (l.startsWith(prefix)) throw new Error("log hỏng");
    };
  };
  it("log ném ở dòng WAIT: job vẫn queued, last_error not_configured, không internal", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.alwaysFail = new TranslationFailure("not_configured", "x");
    throwOn("[translate] WAIT");
    await expect(env.worker.drain()).resolves.toBeDefined();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 0, lastError: "not_configured", nextAttemptAt: iso("10:30") });
    expect(env.logs.some((l) => l.includes("reason=internal"))).toBe(false);
  });
  it("log ném ở dòng FAIL: job failed input_too_large", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.alwaysFail = new TranslationFailure("input_too_large", "x");
    throwOn("[translate] FAIL");
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "input_too_large" });
  });
  it("log ném ở dòng OK: đã ghi bản dịch, job xoá, đúng một TranslationReady", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    throwOn("[translate] OK");
    await env.worker.drain();
    expect(env.repo.getTranslation("title:A")).toBeDefined();
    expect(env.repo.list()).toEqual([]);
    expect(env.bus.published).toHaveLength(1);
  });
  it("process() ném khi job còn running: về queued internal như 006", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.reader.read = () => {
      throw new Error("đọc lỗi");
    };
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", lastError: "internal" });
  });
});

describe("006c AC-5 recover không chạy khi đang có job", () => {
  it("worker.recover() ném khi inFlight > 0, job vẫn running", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    expect(() => env.worker.recover()).toThrow();
    expect(env.repo.list()[0]).toMatchObject({ status: "running", attempts: 1 });
    env.probe.hold = false;
    env.probe.pending.splice(0).forEach((p) => p.release());
    await env.worker.drain();
  });
});

describe("006c AC-2 worker đọc concurrency từ file mỗi lần bơm", () => {
  it("1 → 2 không dựng lại worker; giảm về 1 khi 2 job đang chạy thì không lấy thêm tới khi hết", async () => {
    const file = path.join(env.dir, "cli.json");
    const write = (n: number) => writeFileSync(file, JSON.stringify({ command: "/x/node", concurrency: n }));
    write(1);
    env.concurrencyFn = cliConcurrency(file);
    env.open();
    for (const id of ["A", "B", "C"]) {
      env.reader.set(id, [[`title:${id}`, "title", `題名${id}`]]);
      env.enqueue(id, [`title:${id}`], "new_issue", iso("10:0" + (id.charCodeAt(0) - 64)));
    }
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(1);
    write(2);
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(2);
    write(1);
    env.probe.pending.shift()!.release();
    await flush();
    expect(env.probe.calls).toHaveLength(2); // job C chưa được lấy: còn 1 job đang chạy, giới hạn 1
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    await flush();
    await env.worker.drain();
    expect(env.probe.calls).toHaveLength(3);
    expect(env.repo.list()).toEqual([]);
  });
});

describe("222 AC-4 thời gian chờ tới lượt", () => {
  const minutes = (hm: string) => env.clock.set(iso(hm));

  it("tính từ lúc vào hàng; hẹn thử lại thì tính từ giờ hẹn; job lỗi được dịch lại thì tính từ lúc bấm", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    minutes("10:22");
    expect(env.worker.longestWaitMs()).toBe(22 * 60_000);
    env.probe.failures.push(new TranslationFailure("timeout", "x"), new TranslationFailure("input_too_large", "x"));
    await env.worker.drain();
    expect(env.worker.longestWaitMs()).toBeNull(); // hẹn 10:23, chưa tới giờ
    minutes("10:25");
    await env.worker.drain();
    expect(env.repo.list()[0]!.status).toBe("failed");
    minutes("15:00");
    expect(env.worker.longestWaitMs()).toBeNull();
    env.repo.retryFailed(env.repo.list()[0]!.id, iso("15:00"), { userId: 1, keyRule: "app" });
    minutes("15:01");
    await env.worker.drain();
    expect(env.waits).toEqual([22 * 60, 2 * 60, 60]);
  });

  it("queueNow (226): đang chờ, hẹn giờ, hỏng, chờ lâu nhất; tạm dừng thì không có chờ lâu nhất", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    minutes("10:22");
    expect(env.worker.queueNow()).toEqual({ paused: false, waiting: 1, later: 0, failed: 0, failedOwnKey: 0, longestWaitMs: 22 * 60_000 });
    env.probe.failures.push(new TranslationFailure("timeout", "x"));
    await env.worker.drain();
    env.enqueue("B", ["title:B"], "new_issue", iso("10:22"));
    expect(env.worker.queueNow()).toEqual({ paused: false, waiting: 1, later: 1, failed: 0, failedOwnKey: 0, longestWaitMs: 0 });
    env.paused = true;
    expect(env.worker.queueNow()).toEqual({ paused: true, waiting: 1, later: 1, failed: 0, failedOwnKey: 0, longestWaitMs: null });
    env.paused = false;
    env.probe.failures.push(new TranslationFailure("input_too_large", "x"));
    await env.worker.drain();
    expect(env.worker.queueNow()).toMatchObject({ waiting: 0, later: 1, failed: 1, failedOwnKey: 0, longestWaitMs: null });
  });

  it("không tính lúc app tắt, lúc hàng đợi tạm dừng, lúc máy ngủ", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.reader.set("C", [["title:C", "title", "題名C"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    minutes("12:00"); // app tắt từ 10:00
    env.worker.start();
    await flush();
    env.paused = true;
    env.enqueue("B", ["title:B"], "new_issue", iso("12:00"));
    for (const hm of ["12:01", "12:02", "12:03"]) {
      minutes(hm);
      env.fire();
      await flush();
    }
    expect(env.worker.longestWaitMs()).toBeNull();
    env.paused = false;
    minutes("12:04");
    env.fire();
    await flush();
    env.enqueue("C", ["title:C"], "new_issue", iso("12:04"));
    minutes("20:00"); // máy ngủ: timer 60 giây tới muộn gần 8 giờ
    env.fire();
    await flush();
    expect(env.waits).toEqual([0, 60, 0]);
    env.worker.stop();
    expect(env.worker.longestWaitMs()).toBeNull();
  });

  it("máy ngủ dậy, nhịp đọc máy hỏi trước lần bơm: không tính lúc ngủ; tạm dừng rồi bật lại trong lúc hết slot cũng không tính", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.concurrency = 1;
    env.probe.hold = true;
    env.enqueue("A", ["title:A"], "new_issue");
    env.worker.start();
    await flush();
    env.enqueue("B", ["title:B"], "new_issue");
    minutes("10:01");
    env.fire();
    minutes("18:00");
    expect(env.worker.longestWaitMs()).toBe(0);
    env.fire();
    env.paused = true;
    for (const hm of ["18:01", "18:02", "18:03"]) {
      minutes(hm);
      env.fire();
    }
    env.paused = false;
    minutes("18:04");
    env.fire();
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    await flush();
    expect(env.waits).toEqual([0, 60]);
    env.worker.stop();
  });

  it("nơi nhận số đo ném lỗi thì job vẫn được dịch", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.waits.push = () => {
      throw new Error("x");
    };
    expect((await env.worker.drain()).ok).toBe(1);
  });
});

describe("006c AC-6 vòng lặp", () => {
  it("start bơm ngay; timer theo next_attempt_at sớm nhất, trần 60s, nhịp 60s; kích timer lấy job tới hạn", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new TranslationFailure("timeout", "x"));
    env.worker.start();
    await flush();
    expect(env.sentIssues()).toEqual(["A"]);
    expect(env.repo.list()[0]).toMatchObject({ nextAttemptAt: iso("10:01") });
    expect(env.liveTimers).toHaveLength(1);
    expect(env.lastDelay).toBe(60_000);

    // job B hẹn 10:00:20
    env.enqueue("B", ["title:B"], "new_issue");
    const b = env.repo.claimNext(iso("10:00"))!;
    env.repo.reschedule(b.id, { attempts: 1, nextAttemptAt: iso("10:00", "20"), lastError: "timeout" }, iso("10:00"));
    env.worker.nudge();
    await flush();
    expect(env.lastDelay).toBe(20_000);
    expect(env.liveTimers).toHaveLength(1);

    env.clock.set(iso("10:00", "20"));
    env.fire();
    await flush();
    expect(env.sentIssues()).toEqual(["A", "B"]);
    env.worker.stop();
  });

  it("không có job hẹn giờ: 60s; job hẹn cách 2 giờ: vẫn 60s", async () => {
    env.worker.start();
    expect(env.lastDelay).toBe(60_000);
    env.enqueue("A", ["title:A"], "new_issue");
    const j = env.repo.claimNext(iso("10:00"))!;
    env.repo.reschedule(j.id, { attempts: 1, nextAttemptAt: iso("12:00"), lastError: "timeout" }, iso("10:00"));
    env.worker.nudge();
    await flush();
    expect(env.lastDelay).toBe(60_000);
    env.worker.stop();
  });

  it("delay tối thiểu 1s", async () => {
    env.worker.start();
    env.enqueue("A", ["title:A"], "new_issue");
    const j = env.repo.claimNext(iso("10:00"))!;
    env.repo.reschedule(j.id, { attempts: 1, nextAttemptAt: "2026-11-20T10:00:00.100Z", lastError: "timeout" }, iso("10:00"));
    env.worker.nudge();
    await flush();
    expect(env.lastDelay).toBe(1_000);
    env.worker.stop();
  });

  it("start lần hai không làm gì", () => {
    env.worker.start();
    env.worker.start();
    expect(env.liveTimers).toHaveLength(1);
    env.worker.stop();
  });

  it("claim ném lỗi lưu trữ: log FAIL storage, vẫn còn timer 60s, lần kích sau claim lại được", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    const real = env.repo.claimNext.bind(env.repo);
    let broken = true;
    env.repo.claimNext = (now) => {
      if (broken) throw Object.assign(new Error("busy"), { code: "ERR_SQLITE_ERROR", errcode: 5 });
      return real(now);
    };
    env.worker.start();
    await flush();
    expect(env.logs.some((l) => l.startsWith("[translate] FAIL storage"))).toBe(true);
    expect(env.lastDelay).toBe(60_000);
    broken = false;
    env.fire();
    await flush();
    expect(env.sentIssues()).toEqual(["A"]);
    env.worker.stop();
  });

  it("nudge gộp nhiều lần; không làm gì khi chưa start", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.worker.nudge();
    await flush();
    expect(env.probe.calls).toHaveLength(0);
    env.worker.start();
    await flush();
    env.worker.stop();
  });

  it("start → stop → nudge → flush: không claim, không timer", async () => {
    setIssueA();
    env.worker.start();
    env.worker.stop();
    env.enqueue("A", ["title:A"], "new_issue");
    let claims = 0;
    const real = env.repo.claimNext.bind(env.repo);
    env.repo.claimNext = (now) => {
      claims++;
      return real(now);
    };
    env.worker.nudge();
    await flush();
    expect(claims).toBe(0);
    expect(env.probe.calls).toHaveLength(0);
    expect(env.liveTimers).toHaveLength(0);
  });

  it("nudge ba lần liên tiếp chỉ bơm một lần", async () => {
    env.worker.start();
    await flush();
    let claims = 0;
    const real = env.repo.claimNext.bind(env.repo);
    env.repo.claimNext = (now) => {
      claims++;
      return real(now);
    };
    env.worker.nudge();
    env.worker.nudge();
    env.worker.nudge();
    await flush();
    expect(claims).toBe(1);
    env.worker.stop();
  });
});

describe("006c AC-8 stop()", () => {
  it("không còn timer; job đang chạy xong bình thường, job B không được lấy; stop lần hai không lỗi", async () => {
    env.concurrency = 1;
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    env.enqueue("B", ["title:B"], "new_issue", iso("10:00", "01"));
    env.probe.hold = true;
    env.worker.start();
    await flush();
    expect(env.probe.pending).toHaveLength(1);
    env.worker.stop();
    expect(env.liveTimers).toHaveLength(0);
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    await flush();
    expect(env.repo.getTranslation("title:A")).toBeDefined();
    expect(env.repo.list().map((j) => [j.issueId, j.status])).toEqual([["B", "queued"]]);
    expect(env.liveTimers).toHaveLength(0);
    expect(() => env.worker.stop()).not.toThrow();
  });

  it("nudge đang chờ bị huỷ khi stop", async () => {
    setIssueA();
    env.worker.start();
    env.enqueue("A", ["title:A"], "new_issue");
    env.worker.nudge();
    env.worker.stop();
    await flush();
    expect(env.probe.calls).toHaveLength(0);
  });

  it("DB đóng rồi translator mới trả: không crash, không unhandled rejection", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.hold = true;
    const unhandled: unknown[] = [];
    const onUnhandled = (e: unknown) => unhandled.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      env.worker.start();
      await flush();
      env.worker.stop();
      env.db.close();
      env.probe.hold = false;
      env.probe.pending.shift()!.release();
      await flush();
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});

describe("EngineRunRecord (009 AC-21)", () => {
  it("job OK có gọi engine ghi outcome ok với giờ Clock", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "ok", provider: "claude-cli", keySource: "cli" });
  });

  it("RETRY và FAIL ghi outcome = mã lỗi", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new TranslationFailure("timeout"));
    await env.worker.drain();
    expect(env.repo.counts().queued).toBe(1);
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "timeout", provider: "claude-cli", keySource: "cli" });

    env.enqueue("B", ["title:B"], "new_issue");
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.probe.failures.push(new TranslationFailure("input_too_large"));
    await env.worker.drain();
    expect(env.repo.counts().failed).toBe(1);
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "input_too_large", provider: "claude-cli", keySource: "cli" });
  });

  it("WAIT not_configured ghi outcome not_configured", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new TranslationFailure("not_configured"));
    await env.worker.drain();
    expect(env.engineRuns.value?.outcome).toBe("not_configured");
  });

  it("lỗi ngoài translator (không phải TranslationFailure) ghi internal", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new Error("boom"));
    await env.worker.drain();
    expect(env.engineRuns.value?.outcome).toBe("internal");
  });

  it("job trúng cache hết (engine=skipped) và job SKIP không ghi", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    env.engineRuns.writes.length = 0;
    // cùng nội dung → trúng cache
    env.enqueue("A", ["title:A"], "edited");
    await env.worker.drain();
    expect(env.engineRuns.writes).toEqual([]);
    // issue không còn → SKIP missing
    env.enqueue("Z", ["title:Z"], "new_issue");
    await env.worker.drain();
    expect(env.engineRuns.writes).toEqual([]);
    // issue đóng → SKIP closed
    env.reader.set("C", [["title:C", "title", "題名C"]], true);
    env.enqueue("C", ["title:C"], "new_issue");
    await env.worker.drain();
    expect(env.engineRuns.writes).toEqual([]);
  });

  it("ghi bản ghi ném lỗi thì job vẫn hoàn tất", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.engineRuns.fail = true;
    expect(await env.worker.drain()).toMatchObject({ ok: 1, remaining: 0 });
  });
});

describe("072 AC-14 EngineRunRecord ghi provider của engine đã chọn", () => {
  it("ok, lỗi (retry), not_configured do credential API mất: provider của lần chạy đó", async () => {
    setIssueA();
    env.provider = "anthropic-api";
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "ok", provider: "anthropic-api", keySource: "app" });

    env.provider = "claude-cli";
    env.enqueue("B", ["title:B"], "new_issue");
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.probe.failures.push(new TranslationFailure("process_failed"));
    await env.worker.drain();
    expect(env.engineRuns.value).toEqual({ at: iso("10:00"), outcome: "process_failed", provider: "claude-cli", keySource: "cli" });

    env.enqueue("C", ["title:C"], "new_issue");
    env.reader.set("C", [["title:C", "title", "題名C"]]);
    const broken: Translator = { translate: () => Promise.reject(new TranslationFailure("not_configured", "x", "key_needs_reentry")) };
    env.selectOverride = () => ({ provider: "anthropic-api", translator: broken, keySource: "app" });
    await env.worker.drain();
    expect(env.engineRuns.writes.at(-1)).toEqual({ at: iso("10:00"), outcome: "not_configured", provider: "anthropic-api", keySource: "app" });
  });
});

describe("006b huỷ, tạm dừng, không theo dõi", () => {
  const cancelUseCase = () =>
    new CancelIssueTranslation({ reader: env.reader, jobs: env.repo, unitOfWork: new SqliteUnitOfWork(env.db), publisher: env.bus, clock: env.clock });
  const content = (id: string) => `title:${id}`;
  const setIssue = (id: string, listening = true) => env.reader.set(id, [[content(id), "title", `題名${id}`]], false, listening);

  it("AC-B9 translator bỏ qua signal: huỷ xong mới trả kết quả → job bị xoá, không bản dịch, không TranslationReady, log CANCEL; cache có bản dịch (Dịch ngay sau đó engine=skipped)", async () => {
    setIssue("A");
    env.enqueue("A", [content("A")], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    expect(env.probe.pending).toHaveLength(1);
    const job = env.repo.list()[0]!;
    const result = cancelUseCase().run("A");
    expect(result).toMatchObject({ kind: "ok", cancelledQueued: 0, cancelledRunning: 1, runningJobIds: [job.id] });
    expect(env.repo.get(job.id)?.cancelRequestedAt).not.toBeNull();
    env.worker.abortJobs([job.id]); // Probe bỏ qua signal
    await flush();
    expect(env.repo.get(job.id)).toBeDefined(); // vẫn giữ slot tới khi translator trả
    env.probe.pending.shift()!.release();
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
    expect(env.repo.listTranslationsForIssue("A")).toEqual([]);
    expect(env.bus.published.map((e) => e.type)).toEqual(["IssueTranslationCancelled"]);
    expect(env.logs).toContain(`[translate] CANCEL job=${job.id} ms=0 provider=claude-cli requester=- key=cli`);
    expect(env.engineRuns.writes).toEqual([]);
    // Theo dõi lại + Dịch ngay: trúng cache.
    env.probe.hold = false;
    env.enqueue("A", [content("A")], "edited");
    env.logs.length = 0;
    await env.worker.drain();
    expect(env.logs.some((l) => /^\[translate\] OK .* engine=skipped /.test(l))).toBe(true);
  });

  it("huỷ job đang chạy rồi translator lỗi: vẫn xoá job (không retry, không fail)", async () => {
    setIssue("A");
    env.enqueue("A", [content("A")], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    const job = env.repo.list()[0]!;
    cancelUseCase().run("A");
    env.worker.abortJobs([job.id]);
    env.probe.pending.shift()!.fail(new TranslationFailure("timeout"));
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
    expect(env.logs.some((l) => l.startsWith("[translate] CANCEL "))).toBe(true);
    expect(env.engineRuns.writes).toEqual([]);
  });

  it("huỷ xoá job chờ và job lỗi của issue; issue khác không đổi; gọi lại → 0/0", () => {
    setIssue("A");
    setIssue("B");
    env.enqueue("A", [content("A")], "new_issue");
    env.enqueue("B", [content("B")], "new_issue");
    expect(cancelUseCase().run("A")).toMatchObject({ kind: "ok", cancelledQueued: 1, cancelledRunning: 0, runningJobIds: [] });
    expect(env.repo.list().map((j) => j.issueId)).toEqual(["B"]);
    expect(cancelUseCase().run("A")).toMatchObject({ kind: "ok", cancelledQueued: 0, cancelledRunning: 0 });
    expect(cancelUseCase().run("khong-co")).toEqual({ kind: "issue_not_found" });
  });

  it("tạm dừng: không lấy job; job đang chạy chạy nốt; bật lại thì drain dịch", async () => {
    setIssue("A");
    setIssue("B");
    env.concurrency = 1;
    env.enqueue("A", [content("A")], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    env.enqueue("B", [content("B")], "new_issue", iso("10:01"));
    env.paused = true;
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    expect(await env.worker.drain()).toMatchObject({ ok: 1, remaining: 1 });
    expect(env.repo.list().map((j) => j.issueId)).toEqual(["B"]);
    env.paused = false;
    expect(await env.worker.drain()).toMatchObject({ ok: 1, remaining: 0 });
  });

  it("recover in paused=1 chỉ khi tạm dừng", () => {
    env.worker.recover();
    expect(env.logs.at(-1)).toBe("[queue] START recovered=0 queued=0 failed=0");
    env.paused = true;
    env.worker.recover();
    expect(env.logs.at(-1)).toBe("[queue] START recovered=0 queued=0 failed=0 paused=1");
  });

  it("issue không theo dõi: chỉ dịch mục requested; không còn mục requested thì SKIP unlistened", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["comment:c1", "comment", "コメント"]], false, false);
    env.enqueue("A", ["title:A", "comment:c1"], "new_comment");
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["comment:c1"], occurredAt: iso("10:01"), requester: { userId: 1, keyRule: "app" } });
    await env.worker.drain();
    expect(env.probe.calls.map((c) => c.segments.map((s) => s.id))).toEqual([["comment:c1"]]);
    env.enqueue("A", ["title:A"], "edited");
    env.logs.length = 0;
    expect(await env.worker.drain()).toMatchObject({ ok: 0, skipped: 1 });
    expect(env.logs[0]).toMatch(/^\[translate\] SKIP job=\d+ reason=unlistened requester=-$/);
  });
});

describe("052 AC-13 job đổi trạng thái phát tín hiệu thay đổi", () => {
  const TOPICS = ["translator.issues", "translator.queue", "translator.status"];
  it("nhận chạy rồi xong: mỗi lần đổi phát issues, queue, status", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.signals.length).toBeGreaterThanOrEqual(2);
    for (const t of env.signals) expect(t).toEqual(TOPICS);
  });
  it("lỗi và hẹn thử lại cũng phát", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new TranslationFailure("timeout"));
    env.worker.pump();
    await flush();
    expect(env.signals.length).toBeGreaterThanOrEqual(2);
  });
  it("không có job thì không phát", () => {
    env.worker.pump();
    expect(env.signals).toEqual([]);
  });
});

describe("071 AC-11 engine chọn theo mỗi lần chạy job, provider trong dòng [translate]", () => {
  /** Translator luôn ném một lỗi cho trước (vd. credential không dùng được → not_configured), đếm số lần gọi. */
  class Throwing implements Translator {
    calls = 0;
    constructor(private readonly error: Error) {}
    async translate(): Promise<TranslationResult> {
      this.calls++;
      throw this.error;
    }
  }

  it("select() gọi một lần mỗi lần chạy, ngay trước translate; provider của engine vào dòng OK", async () => {
    setIssueA();
    env.provider = "anthropic-api";
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.selects).toEqual(["anthropic-api"]);
    expect(env.logs).toEqual([expect.stringMatching(/^\[translate\] OK job=1 .* provider=anthropic-api requester=- key=app$/)]);
  });

  it("job SKIP (issue không còn) không gọi select(), dòng SKIP không có provider", async () => {
    env.enqueue("Z", ["title:Z"], "new_issue");
    await env.worker.drain();
    expect(env.selects).toEqual([]);
    expect(env.logs).toEqual(["[translate] SKIP job=1 reason=missing requester=-"]);
  });

  it("lần thử lại đọc provider lúc bắt đầu chạy: RETRY provider=anthropic-api rồi OK provider=claude-cli requester=- key=cli", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.provider = "anthropic-api";
    env.probe.failures.push(new TranslationFailure("process_failed"));
    await env.worker.drain();
    expect(env.logs.at(-1)).toBe("[translate] RETRY job=1 reason=process_failed attempt=1/3 next=60s ms=0 provider=anthropic-api requester=- key=app");
    env.provider = "claude-cli";
    env.clock.set(iso("10:02"));
    await env.worker.drain();
    expect(env.selects).toEqual(["anthropic-api", "claude-cli"]);
    expect(env.logs.at(-1)).toMatch(/^\[translate\] OK job=1 .* attempt=2 ms=0 provider=claude-cli requester=- key=cli$/);
  });

  it("lần chạy đang dở chạy nốt bằng engine đã chọn: đổi provider giữa chừng không gọi lại select(), job sau dùng provider mới", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.concurrency = 1;
    env.probe.hold = true;
    env.enqueue("A", ["title:A"], "new_issue");
    env.worker.pump();
    await flush();
    expect(env.selects).toEqual(["claude-cli"]);
    env.provider = "anthropic-api"; // admin đổi radio khi job A đang chạy
    env.enqueue("B", ["title:B"], "new_issue");
    env.probe.hold = false;
    env.probe.pending.shift()!.release();
    await env.worker.drain();
    expect(env.selects).toEqual(["claude-cli", "anthropic-api"]);
    expect(env.logs.filter((l) => l.startsWith("[translate] OK")).map((l) => /provider=(\S+) requester=/.exec(l)?.[1])).toEqual(["claude-cli", "anthropic-api"]);
  });

  it("credential không dùng được (engine ném not_configured): WAIT provider=anthropic-api, không trừ lượt, không gọi engine khác", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    const broken = new Throwing(new TranslationFailure("not_configured", "API chưa dùng được", "key_needs_reentry"));
    env.selectOverride = () => ({ provider: "anthropic-api", translator: broken, keySource: "app" });
    await env.worker.drain();
    expect(broken.calls).toBe(1);
    expect(env.probe.calls).toEqual([]);
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", attempts: 0, lastError: "not_configured" });
    expect(env.logs).toEqual(["[translate] WAIT job=1 reason=not_configured next=1800s provider=anthropic-api requester=- key=app"]);
    for (const s of ["key_needs_reentry", "API chưa"]) expect(env.logs.join("\n")).not.toContain(s);
  });

  it("FAIL hết lượt mang provider", async () => {
    env.withPolicy({ maxAttempts: 1, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 });
    setIssueA();
    env.provider = "anthropic-api";
    env.enqueue("A", ["title:A"], "new_issue");
    env.probe.failures.push(new TranslationFailure("bad_output"));
    await env.worker.drain();
    expect(env.logs.at(-1)).toBe("[translate] FAIL job=1 reason=bad_output attempt=1/1 ms=0 provider=anthropic-api requester=- key=app");
  });

  it("huỷ khi đang chạy: CANCEL mang provider của lần chạy", async () => {
    setIssueA();
    env.provider = "anthropic-api";
    env.probe.hold = true;
    const job = env.enqueue("A", ["title:A"], "new_issue");
    env.worker.pump();
    await flush();
    new CancelIssueTranslation({ reader: env.reader, jobs: env.repo, unitOfWork: new SqliteUnitOfWork(env.db), publisher: env.bus, clock: env.clock }).run("A");
    env.probe.pending.shift()!.release();
    await env.worker.drain();
    expect(env.logs).toContain(`[translate] CANCEL job=${job.id} ms=0 provider=anthropic-api requester=- key=app`);
  });

  it("select() ném lỗi: job về queued như internal, dòng RETRY không có provider (chưa chọn engine)", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.selectOverride = () => {
      throw new Error("setting hỏng");
    };
    await env.worker.drain();
    expect(env.probe.calls).toEqual([]);
    expect(env.logs).toEqual(["[translate] FAIL internal", "[translate] RETRY job=1 reason=internal attempt=1/3 next=60s ms=0 requester=-"]);
  });
});

describe("116 AC-17/AC-18 worker chọn engine theo người yêu cầu, ghi nguồn key, log requester=/key=", () => {
  const MEM: TranslationRequester = { userId: 7, keyRule: "requester" };
  const request = (issueId: string, contentIds: string[], requester: TranslationRequester) =>
    env.repo.requestTranslation({ projectId: "p", issueId, contentIds, occurredAt: iso("10:00"), requester });

  it("select() nhận người yêu cầu của job (null cho job của poll)", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.enqueue("A", ["title:A"], "new_issue");
    request("B", ["title:B"], MEM);
    await env.worker.drain();
    expect(env.selectedFor).toEqual([MEM, null]);
  });

  it("nguồn key ghi lên job ngay sau select() (còn thấy khi job lỗi), dòng log có requester= và key=", async () => {
    setIssueA();
    request("A", ["title:A"], MEM);
    env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "user" });
    env.probe.failures.push(new TranslationFailure("timeout"));
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", lastKeySource: "user", requester: MEM });
    expect(env.logs.at(-1)).toBe("[translate] RETRY job=1 reason=timeout attempt=1/3 next=60s ms=0 provider=anthropic-api requester=7 key=user");
    env.clock.set(iso("10:02"));
    await env.worker.drain();
    expect(env.logs.at(-1)).toMatch(/^\[translate\] OK job=1 .* provider=anthropic-api requester=7 key=user$/);
  });

  it("227 queueNow tách job hỏng vì key riêng của người yêu cầu bị từ chối hay hết hạn mức", async () => {
    setIssueA();
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.reader.set("C", [["title:C", "title", "題名C"]]);
    env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "user" });
    for (const [id, failure] of [["A", ["process_failed", "x", "key_rejected"]], ["B", ["process_failed", "x", "rate_limited"]], ["C", ["input_too_large", "x"]]] as const) {
      request(id, [`title:${id}`], MEM);
      env.probe.failures.push(new TranslationFailure(...(failure as unknown as ConstructorParameters<typeof TranslationFailure>)));
      await env.worker.drain();
    }
    expect(env.repo.failedCountsByReason()).toEqual({ key_rejected: 1, rate_limited: 1, input_too_large: 1 });
    expect(env.worker.queueNow()).toMatchObject({ failed: 3, failedOwnKey: 2 });
  });

  it("job của poll: requester=-; CLI → key=cli", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    await env.worker.drain();
    expect(env.logs).toEqual([expect.stringMatching(/^\[translate\] OK job=1 .* provider=claude-cli requester=- key=cli$/)]);
  });

  it("AC-13 bộ chọn không có key cho luật requester (keySource null): failed key_unavailable ngay, attempts 0, không ghi nguồn key, dòng không có key=", async () => {
    setIssueA();
    request("A", ["title:A"], MEM);
    const broken: Translator = { translate: async () => { throw new TranslationFailure("not_configured", "x", "shared_key_off"); } };
    env.selectOverride = () => ({ provider: "anthropic-api", translator: broken, keySource: null });
    expect(await env.worker.drain()).toMatchObject({ failed: 1, retried: 0 });
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "key_unavailable", attempts: 0, lastKeySource: null, requester: MEM });
    expect(env.logs.at(-1)).toBe("[translate] FAIL job=1 reason=key_unavailable attempt=1/3 ms=0 provider=anthropic-api requester=7");
    expect(env.engineRuns.value?.outcome).toBe("key_unavailable");
    expect(env.engineRuns.value?.keySource).toBeUndefined(); // bộ chọn không cho key: không có nguồn key
    expect(env.worker.queueNow()).toMatchObject({ failed: 1, failedOwnKey: 0 }); // 227: có thể do admin tắt key chung, nên admin phải thấy
  });

  it("job SKIP có job: dòng có requester=", async () => {
    request("Z", ["title:Z"], MEM);
    await env.worker.drain();
    expect(env.logs).toEqual(["[translate] SKIP job=1 reason=missing requester=7"]);
  });

  it("AC-10 key riêng (user) bị từ chối (detail key_rejected | access_denied): failed ngay, attempts 0, không chạy lại khi đồng hồ tiến", async () => {
    for (const detail of ["key_rejected", "access_denied"]) {
      env.cleanup();
      env = new Env();
      setIssueA();
      request("A", ["title:A"], MEM);
      env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "user" });
      env.probe.failures.push(new TranslationFailure("process_failed", "LiteLLM", detail));
      expect(await env.worker.drain()).toMatchObject({ failed: 1, retried: 0 });
      expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "key_rejected", attempts: 0, lastKeySource: "user", requester: MEM, nextAttemptAt: null });
      expect(env.logs.at(-1)).toBe("[translate] FAIL job=1 reason=key_rejected attempt=1/3 ms=0 provider=anthropic-api requester=7 key=user");
      expect(env.engineRuns.value).toMatchObject({ outcome: "key_rejected", keySource: "user" }); // 116 A-3: Tình trạng không coi là engine_failed
      env.clock.set(iso("11:00"));
      await env.worker.drain();
      expect(env.probe.calls).toHaveLength(1);
    }
  });

  it("AC-11 key riêng hết hạn mức (detail rate_limited): failed rate_limited ngay, attempts 0", async () => {
    setIssueA();
    request("A", ["title:A"], MEM);
    env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "user" });
    env.probe.failures.push(new TranslationFailure("process_failed", "LiteLLM", "rate_limited"));
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "failed", lastError: "rate_limited", attempts: 0 });
  });

  it("AC-12 key của app lỗi (job của poll hoặc job member dùng key chung): chờ retryMaxDelaySec, attempts không đổi, tự chạy lại", async () => {
    setIssueA();
    env.enqueue("A", ["title:A"], "new_issue");
    env.provider = "anthropic-api";
    env.probe.failures.push(new TranslationFailure("process_failed", "LiteLLM", "key_rejected"));
    expect(await env.worker.drain()).toMatchObject({ failed: 0, retried: 1 });
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", lastError: "key_rejected", attempts: 0, nextAttemptAt: iso("10:30") });
    expect(env.logs.at(-1)).toBe("[translate] WAIT job=1 reason=key_rejected next=1800s provider=anthropic-api requester=- key=app");
    env.clock.set(iso("10:05"));
    await env.worker.drain();
    expect(env.probe.calls).toHaveLength(1);
    env.clock.set(iso("10:30"));
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
    expect(env.probe.calls).toHaveLength(2);

    request("B", ["title:B"], MEM);
    env.reader.set("B", [["title:B", "title", "題名B"]]);
    env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "app" });
    env.probe.failures.push(new TranslationFailure("process_failed", "LiteLLM", "rate_limited"));
    await env.worker.drain();
    expect(env.repo.listJobsForIssue("B")[0]).toMatchObject({ status: "queued", lastError: "rate_limited", attempts: 0, requester: MEM, lastKeySource: "app" });
  });

  it("process_failed không có detail key (hoặc detail khác) vẫn là lỗi dịch thường: thử lại, tính lượt", async () => {
    setIssueA();
    request("A", ["title:A"], MEM);
    env.selectOverride = () => ({ provider: "anthropic-api", translator: env.cache, keySource: "user" });
    env.probe.failures.push(new TranslationFailure("process_failed", "LiteLLM", "network"));
    await env.worker.drain();
    expect(env.repo.list()[0]).toMatchObject({ status: "queued", lastError: "process_failed", attempts: 1 });
  });

  it("lỗi internal trước khi chọn engine: dòng có requester= nhưng không provider/key", async () => {
    setIssueA();
    request("A", ["title:A"], MEM);
    env.selectOverride = () => {
      throw new Error("đọc setting lỗi");
    };
    await env.worker.drain();
    expect(env.logs).toEqual(["[translate] FAIL internal", "[translate] RETRY job=1 reason=internal attempt=1/3 next=60s ms=0 requester=7"]);
  });
});

describe("120a AC-11 gỡ board khi job của issue bị xoá đang chạy", () => {
  it("handler ProjectRemoved đặt cờ huỷ; worker hoàn tất sau đó → không lưu bản dịch, không TranslationReady, log CANCEL", async () => {
    env.reader.set("I_ONLY", [["title:I_ONLY", "title", "題名"]]);
    env.enqueue("I_ONLY", ["title:I_ONLY"], "new_issue");
    env.probe.hold = true;
    env.worker.pump();
    await flush();
    const job = env.repo.list()[0]!;
    new SqliteUnitOfWork(env.db).run(() =>
      new PurgeTranslationsOnProjectRemoved(env.repo).handle({ type: "ProjectRemoved", projectId: "p", removedBy: 1, purgedIssueIds: ["I_ONLY"], occurredAt: iso("10:01") }),
    );
    expect(env.repo.get(job.id)?.cancelRequestedAt).toBe(iso("10:01"));
    env.probe.pending.shift()!.release();
    await env.worker.drain();
    expect(env.repo.list()).toEqual([]);
    expect(env.repo.listTranslationsForIssue("I_ONLY")).toEqual([]);
    expect(env.bus.published).toEqual([]);
    expect(env.logs.some((l) => l.startsWith(`[translate] CANCEL job=${job.id} `))).toBe(true);
  });
});

describe("231 AC-6 dịch bù bỏ qua nội dung đang có bản dịch đúng", () => {
  const ALL = ["title:A", "body:A", "comment:c1"];
  const sent = () => env.probe.calls.map((c) => c.segments.map((s) => s.id));
  beforeEach(async () => {
    setIssueA();
    env.enqueue("A", ["title:A", "body:A"], "new_issue");
    await env.worker.drain();
    env.db.raw.exec("DELETE FROM translation"); // bộ đệm đã dọn
    env.probe.calls = [];
    env.logs = [];
    env.bus.reset();
  });

  it("chỉ gửi đoạn chưa dịch, hay dịch từ chữ cũ", async () => {
    env.reader.set("A", [["title:A", "title", "題名A"], ["body:A", "body", "本文 đã sửa"], ["comment:c1", "comment", "コメントA1"]]);
    env.enqueue("A", ALL, "catch_up");
    await env.worker.drain();
    expect([sent(), env.repo.list(), env.repo.listTranslationsForIssue("A").length]).toEqual([[["body:A", "comment:c1"]], [], 3]);
    expect(env.bus.published).toMatchObject([{ type: "TranslationReady", contents: [{ contentId: "body:A" }, { contentId: "comment:c1" }] }]);
  });

  it("issue mở lại kèm comment mới: chỉ gửi comment, title làm gợi ý, chỉ báo comment", async () => {
    env.enqueue("A", ["comment:c1"], "new_comment");
    env.enqueue("A", ["title:A", "body:A"], "catch_up");
    await env.worker.drain();
    expect([sent(), env.probe.calls[0]!.context.hint]).toEqual([[["comment:c1"]], "題名A"]);
    expect(env.bus.published).toMatchObject([{ type: "TranslationReady", contents: [{ contentId: "comment:c1", reason: "new_comment" }] }]);
  });

  it("dịch bù hỏng hẳn rồi có người bấm Dịch ngay: việc chỉ còn phần chưa dịch", async () => {
    env.probe.failures = [new TranslationFailure("input_too_large", "dài")];
    env.enqueue("A", ALL, "catch_up");
    await env.worker.drain();
    expect(env.repo.list()).toMatchObject([{ status: "failed", items: [{ contentId: "comment:c1" }] }]);
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["comment:c1"], occurredAt: iso("10:10"), requester: { userId: 1, keyRule: "app" } });
    await env.worker.drain();
    expect(sent()).toEqual([["comment:c1"], ["comment:c1"]]);
  });

  it("đã có đủ bản dịch đúng thì bỏ việc, không gọi AI, không báo gì, bản dịch giữ nguyên", async () => {
    const before = env.repo.listTranslationsForIssue("A");
    env.enqueue("A", ["title:A", "body:A"], "catch_up");
    expect(await env.worker.drain()).toMatchObject({ skipped: 1, remaining: 0 });
    expect([sent(), env.repo.list(), env.bus.published, env.repo.listTranslationsForIssue("A"), env.logs]).toEqual([[], [], [], before, ["[translate] SKIP job=2 reason=translated requester=-"]]);
  });

  it("lý do khác thì vẫn dịch, vì người dùng chờ hoặc được báo", async () => {
    for (const reason of ["new_issue", "new_comment", "edited"] as const) {
      env.enqueue("A", ["body:A"], reason);
      await env.worker.drain();
      env.db.raw.exec("DELETE FROM translation");
    }
    env.repo.requestTranslation({ projectId: "p", issueId: "A", contentIds: ["body:A"], occurredAt: iso("10:00"), requester: { userId: 1, keyRule: "app" } });
    await env.worker.drain();
    expect(sent()).toEqual([["body:A"], ["body:A"], ["body:A"], ["body:A"]]);
  });

  it("sửa rồi sửa về như cũ trong lúc bản của chữ giữa chừng đang dịch dở: bản sai được dịch lại", async () => {
    env.probe.hold = true;
    env.reader.set("A", [["body:A", "body", "chữ giữa chừng"]]);
    env.enqueue("A", ["body:A"], "edited");
    env.worker.pump();
    await flush();
    env.reader.set("A", [["body:A", "body", "本文A"]]);
    env.enqueue("A", ["body:A"], "catch_up");
    env.probe.hold = false;
    env.probe.pending.splice(0).forEach((p) => p.release());
    await env.worker.drain();
    expect([sent().length, env.repo.getTranslation("body:A")?.sourceHash]).toEqual([2, sha("本文A")]);
  });

  it("việc bị giữ lúc tạm dừng board rồi được thả (018): chữ đã sửa về như cũ thì không dịch lại", async () => {
    env.enqueue("A", ["body:A"], "edited");
    env.repo.hold(["A"]);
    env.repo.release(["A"], iso("10:05"));
    await env.worker.drain();
    expect([sent(), env.repo.list()]).toEqual([[], []]);
  });
});
