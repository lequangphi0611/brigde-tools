import { describe, expect, it } from "vitest";
import { formatQueueFailLine, formatQueueStartLine, formatQueueStopLine, formatTranslateLine, type TranslateOutcome } from "./translate-line.ts";

describe("AC-23 dòng log chỉ có mã và số", () => {
  const cases: Array<[TranslateOutcome, string]> = [
    [{ kind: "ok", jobId: 17, segments: 3, chars: 1450, engine: "called", attempt: 1, ms: 153842, provider: "claude-cli" }, "[translate] OK job=17 segments=3 chars=1450 engine=called attempt=1 ms=153842 provider=claude-cli"],
    [{ kind: "ok", jobId: 19, segments: 3, chars: 41210, engine: "called", attempt: 1, ms: 412345, outTokens: 27311, provider: "anthropic-api" }, "[translate] OK job=19 segments=3 chars=41210 engine=called attempt=1 ms=412345 outTokens=27311 provider=anthropic-api"],
    [{ kind: "fail", jobId: 21, reason: "output_too_large", attempt: 1, maxAttempts: 3, ms: 9, provider: "anthropic-api" }, "[translate] FAIL job=21 reason=output_too_large attempt=1/3 ms=9 provider=anthropic-api"],
    [{ kind: "ok", jobId: 18, segments: 1, chars: 210, engine: "skipped", attempt: 1, ms: 4, provider: "anthropic-api" }, "[translate] OK job=18 segments=1 chars=210 engine=skipped attempt=1 ms=4 provider=anthropic-api"],
    [{ kind: "retry", jobId: 19, reason: "timeout", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 300012 }, "[translate] RETRY job=19 reason=timeout attempt=1/3 next=60s ms=300012"],
    [{ kind: "fail", jobId: 19, reason: "timeout", attempt: 3, maxAttempts: 3, ms: 300010 }, "[translate] FAIL job=19 reason=timeout attempt=3/3 ms=300010"],
    [{ kind: "fail", jobId: 20, reason: "input_too_large", attempt: 1, maxAttempts: 3, ms: 12 }, "[translate] FAIL job=20 reason=input_too_large attempt=1/3 ms=12"],
    [{ kind: "wait", jobId: 21, reason: "not_configured", nextSec: 1800 }, "[translate] WAIT job=21 reason=not_configured next=1800s"],
    [{ kind: "skip", jobId: 22, reason: "closed" }, "[translate] SKIP job=22 reason=closed"],
    [{ kind: "skip", jobId: 23, reason: "unlistened" }, "[translate] SKIP job=23 reason=unlistened"],
    [{ kind: "skip", jobId: 23, reason: "translated" }, "[translate] SKIP job=23 reason=translated"],
    // 116 (D-5): dòng có job nối requester=<userId>|- (SKIP không có provider/key: chưa chọn engine); mã lỗi key.
    [{ kind: "skip", jobId: 24, reason: "missing", requester: 7 }, "[translate] SKIP job=24 reason=missing requester=7"],
    [{ kind: "skip", jobId: 25, reason: "closed", requester: null }, "[translate] SKIP job=25 reason=closed requester=-"],
    [
      { kind: "fail", jobId: 26, reason: "key_rejected", attempt: 1, maxAttempts: 3, ms: 9, provider: "anthropic-api", requester: 7, keySource: "user" },
      "[translate] FAIL job=26 reason=key_rejected attempt=1/3 ms=9 provider=anthropic-api requester=7 key=user",
    ],
    [{ kind: "wait", jobId: 27, reason: "rate_limited", nextSec: 1800, provider: "anthropic-api", requester: null, keySource: "app" }, "[translate] WAIT job=27 reason=rate_limited next=1800s provider=anthropic-api requester=- key=app"],
    [{ kind: "cancel", jobId: 24, ms: 1200, provider: "claude-cli" }, "[translate] CANCEL job=24 ms=1200 provider=claude-cli"],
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
    const line = formatTranslateLine({ kind: "ok", jobId: 1, segments: 1, chars: 5, engine: "called", attempt: 1, ms: 1, provider: "claude-cli" });
    expect(line).not.toMatch(/title:|body:|comment:|owner/);
  });
});

describe("071 AC-11 dòng [translate] ghi provider", () => {
  const cases: Array<[TranslateOutcome, string]> = [
    [{ kind: "retry", jobId: 19, reason: "process_failed", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 12, provider: "anthropic-api" }, "[translate] RETRY job=19 reason=process_failed attempt=1/3 next=60s ms=12 provider=anthropic-api"],
    [{ kind: "fail", jobId: 19, reason: "timeout", attempt: 3, maxAttempts: 3, ms: 300010, provider: "claude-cli" }, "[translate] FAIL job=19 reason=timeout attempt=3/3 ms=300010 provider=claude-cli"],
    [{ kind: "wait", jobId: 21, reason: "not_configured", nextSec: 1800, provider: "anthropic-api" }, "[translate] WAIT job=21 reason=not_configured next=1800s provider=anthropic-api"],
    [{ kind: "cancel", jobId: 24, ms: 1200, provider: "anthropic-api" }, "[translate] CANCEL job=24 ms=1200 provider=anthropic-api"],
  ];
  it.each(cases)("%j", (outcome, line) => {
    expect(formatTranslateLine(outcome)).toBe(line);
  });

  it("nối cuối: phần trước provider giống hệt dòng không có provider (thứ tự trường cũ giữ nguyên)", () => {
    const base: TranslateOutcome[] = [
      { kind: "retry", jobId: 1, reason: "timeout", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 5 },
      { kind: "fail", jobId: 1, reason: "bad_output", attempt: 3, maxAttempts: 3, ms: 5 },
      { kind: "wait", jobId: 1, reason: "not_configured", nextSec: 1800 },
    ];
    for (const o of base) {
      for (const provider of ["claude-cli", "anthropic-api"] as const) {
        expect(formatTranslateLine({ ...o, provider } as TranslateOutcome)).toBe(`${formatTranslateLine(o)} provider=${provider}`);
      }
    }
  });

  it("skip, storage, internal không có provider", () => {
    for (const o of [{ kind: "skip", jobId: 1, reason: "missing" }, { kind: "storage", sqliteCode: 5 }, { kind: "internal" }] as TranslateOutcome[]) {
      expect(formatTranslateLine(o)).not.toContain("provider=");
    }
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

describe("116 AC-18 dòng [translate] ghi người yêu cầu và nguồn key", () => {
  const cases: Array<[TranslateOutcome, string]> = [
    [{ kind: "ok", jobId: 17, segments: 3, chars: 1450, engine: "called", attempt: 1, ms: 15, provider: "anthropic-api", requester: 7, keySource: "user" }, "[translate] OK job=17 segments=3 chars=1450 engine=called attempt=1 ms=15 provider=anthropic-api requester=7 key=user"],
    [{ kind: "ok", jobId: 18, segments: 1, chars: 210, engine: "skipped", attempt: 1, ms: 4, provider: "claude-cli", requester: null, keySource: "cli" }, "[translate] OK job=18 segments=1 chars=210 engine=skipped attempt=1 ms=4 provider=claude-cli requester=- key=cli"],
    [{ kind: "retry", jobId: 19, reason: "timeout", attempt: 1, maxAttempts: 3, nextSec: 60, ms: 12, provider: "anthropic-api", requester: 1, keySource: "app" }, "[translate] RETRY job=19 reason=timeout attempt=1/3 next=60s ms=12 provider=anthropic-api requester=1 key=app"],
    [{ kind: "fail", jobId: 20, reason: "internal", attempt: 1, maxAttempts: 3, ms: 3, requester: 7 }, "[translate] FAIL job=20 reason=internal attempt=1/3 ms=3 requester=7"],
    [{ kind: "wait", jobId: 21, reason: "not_configured", nextSec: 1800, provider: "anthropic-api", requester: 7 }, "[translate] WAIT job=21 reason=not_configured next=1800s provider=anthropic-api requester=7"],
    [{ kind: "cancel", jobId: 24, ms: 1200, provider: "claude-cli", requester: null, keySource: "cli" }, "[translate] CANCEL job=24 ms=1200 provider=claude-cli requester=- key=cli"],
  ];
  it.each(cases)("%j", (outcome, line) => {
    expect(formatTranslateLine(outcome)).toBe(line);
  });

  it("không chứa token, model, username: chỉ id số hoặc '-' và mã nguồn key", () => {
    const line = formatTranslateLine({ kind: "ok", jobId: 1, segments: 1, chars: 5, engine: "called", attempt: 1, ms: 1, provider: "anthropic-api", requester: 42, keySource: "user" });
    expect(line).toMatch(/ requester=42 key=user$/);
    expect(line).not.toMatch(/sk-|model|user:|username/);
  });
});
