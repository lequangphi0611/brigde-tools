import { describe, expect, it } from "vitest";
import { formatQueueFailLine, formatQueueStartLine, formatQueueStopLine, formatTranslateLine, type TranslateOutcome } from "./translate-line.ts";

describe("AC-23 dòng log chỉ có mã và số", () => {
  const cases: Array<[TranslateOutcome, string]> = [
    [{ kind: "ok", jobId: 17, segments: 3, chars: 1450, engine: "called", attempt: 1, ms: 153842 }, "[translate] OK job=17 segments=3 chars=1450 engine=called attempt=1 ms=153842"],
    [{ kind: "ok", jobId: 18, segments: 1, chars: 210, engine: "skipped", attempt: 1, ms: 4 }, "[translate] OK job=18 segments=1 chars=210 engine=skipped attempt=1 ms=4"],
    [{ kind: "retry", jobId: 19, reason: "timeout", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 300012 }, "[translate] RETRY job=19 reason=timeout attempt=1/3 next=60s ms=300012"],
    [{ kind: "fail", jobId: 19, reason: "timeout", attempt: 3, maxAttempts: 3, ms: 300010 }, "[translate] FAIL job=19 reason=timeout attempt=3/3 ms=300010"],
    [{ kind: "fail", jobId: 20, reason: "input_too_large", attempt: 1, maxAttempts: 3, ms: 12 }, "[translate] FAIL job=20 reason=input_too_large attempt=1/3 ms=12"],
    [{ kind: "wait", jobId: 21, reason: "not_configured", nextSec: 1800 }, "[translate] WAIT job=21 reason=not_configured next=1800s"],
    [{ kind: "skip", jobId: 22, reason: "closed" }, "[translate] SKIP job=22 reason=closed"],
    [{ kind: "skip", jobId: 23, reason: "unlistened" }, "[translate] SKIP job=23 reason=unlistened"],
    [{ kind: "cancel", jobId: 24, ms: 1200 }, "[translate] CANCEL job=24 ms=1200"],
    [{ kind: "storage", sqliteCode: 5 }, "[translate] FAIL storage sqlite=5"],
    [{ kind: "storage" }, "[translate] FAIL storage"],
    [{ kind: "internal" }, "[translate] FAIL internal"],
  ];
  it.each(cases)("%j", (outcome, line) => {
    expect(formatTranslateLine(outcome)).toBe(line);
  });
  it("START", () => {
    expect(formatQueueStartLine({ recovered: 1, queued: 3, failed: 0 })).toBe("[queue] START recovered=1 queued=3 failed=0");
  });
  it("START có paused=1 chỉ khi tạm dừng", () => {
    expect(formatQueueStartLine({ recovered: 0, queued: 2, failed: 1, paused: true })).toBe("[queue] START recovered=0 queued=2 failed=1 paused=1");
    expect(formatQueueStartLine({ recovered: 0, queued: 2, failed: 1, paused: false })).toBe("[queue] START recovered=0 queued=2 failed=1");
  });
  it("kiểu outcome không có chỗ cho owner, node id, ContentId, title, text (mọi trường là số hoặc mã)", () => {
    const line = formatTranslateLine({ kind: "ok", jobId: 1, segments: 1, chars: 5, engine: "called", attempt: 1, ms: 1 });
    expect(line).not.toMatch(/title:|body:|comment:|owner/);
  });
});

describe("006c AC-13 dòng [queue] mới", () => {
  it("STOP và FAIL chỉ có mã và số", () => {
    expect(formatQueueStopLine({ running: 0 })).toBe("[queue] STOP running=0");
    expect(formatQueueStopLine({ running: 2 })).toBe("[queue] STOP running=2");
    expect(formatQueueFailLine({ kind: "storage", sqliteCode: 5 })).toBe("[queue] FAIL storage sqlite=5");
    expect(formatQueueFailLine({ kind: "storage" })).toBe("[queue] FAIL storage");
    expect(formatQueueFailLine({ kind: "internal" })).toBe("[queue] FAIL internal");
  });
});
