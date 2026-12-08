import type { JobErrorCode } from "../domain/translation-job.ts";

/**
 * Kết quả của một lần xử lý job, để in dòng `[translate] …`. Chỉ mã và số: không owner, node id, ContentId,
 * title hay nội dung. `job` là id số của hàng `job`.
 */
export type TranslateOutcome =
  | { kind: "ok"; jobId: number; segments: number; chars: number; engine: "called" | "skipped"; attempt: number; ms: number }
  | { kind: "retry"; jobId: number; reason: JobErrorCode; attempt: number; maxAttempts: number; nextSec: number; ms: number }
  | { kind: "fail"; jobId: number; reason: JobErrorCode; attempt: number; maxAttempts: number; ms: number }
  | { kind: "wait"; jobId: number; reason: JobErrorCode; nextSec: number }
  | { kind: "skip"; jobId: number; reason: "closed" | "missing" | "unlistened" }
  | { kind: "cancel"; jobId: number; ms: number }
  | { kind: "storage"; sqliteCode?: number }
  | { kind: "internal" };

export function formatTranslateLine(o: TranslateOutcome): string {
  switch (o.kind) {
    case "ok":
      return `[translate] OK job=${o.jobId} segments=${o.segments} chars=${o.chars} engine=${o.engine} attempt=${o.attempt} ms=${o.ms}`;
    case "retry":
      return `[translate] RETRY job=${o.jobId} reason=${o.reason} attempt=${o.attempt}/${o.maxAttempts} next=${o.nextSec}s ms=${o.ms}`;
    case "fail":
      return `[translate] FAIL job=${o.jobId} reason=${o.reason} attempt=${o.attempt}/${o.maxAttempts} ms=${o.ms}`;
    case "wait":
      return `[translate] WAIT job=${o.jobId} reason=${o.reason} next=${o.nextSec}s`;
    case "skip":
      return `[translate] SKIP job=${o.jobId} reason=${o.reason}`;
    case "cancel":
      return `[translate] CANCEL job=${o.jobId} ms=${o.ms}`;
    case "storage":
      return o.sqliteCode !== undefined ? `[translate] FAIL storage sqlite=${o.sqliteCode}` : "[translate] FAIL storage";
    case "internal":
      return "[translate] FAIL internal";
  }
}

/** `paused=1` chỉ xuất hiện khi hàng đợi đang tạm dừng (006b); dòng cũ không đổi. */
export function formatQueueStartLine(s: { recovered: number; queued: number; failed: number; paused?: boolean }): string {
  return `[queue] START recovered=${s.recovered} queued=${s.queued} failed=${s.failed}${s.paused ? " paused=1" : ""}`;
}

export function formatQueueStopLine(s: { running: number }): string {
  return `[queue] STOP running=${s.running}`;
}

export type QueueFailure = { kind: "storage"; sqliteCode?: number } | { kind: "internal" };

export function formatQueueFailLine(f: QueueFailure): string {
  if (f.kind === "internal") return "[queue] FAIL internal";
  return f.sqliteCode !== undefined ? `[queue] FAIL storage sqlite=${f.sqliteCode}` : "[queue] FAIL storage";
}

/** Kết quả một lần `drain()`. `remaining` = job còn `queued` hoặc `running`. */
export interface TranslationReport {
  readonly ok: number;
  readonly retried: number;
  readonly failed: number;
  readonly skipped: number;
  readonly remaining: number;
}
