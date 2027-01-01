import type { JobErrorCode, JobKeySource } from "../domain/translation-job.ts";
import type { TranslationProviderId } from "../domain/translation-provider.ts";

/**
 * Kết quả của một lần xử lý job, để in dòng `[translate] …`. Chỉ mã và số: không owner, node id, ContentId,
 * title hay nội dung. `job` là id số của hàng `job`.
 *
 * (071, D-8) `provider` = provider của engine đã chọn cho lần chạy (không model, base URL, key, `detail`), nối cuối dòng. `ok` và
 * `cancel` luôn có (chỉ xảy ra sau khi chọn engine); `retry`/`fail`/`wait` vắng chỉ khi lỗi `internal` xảy ra trước khi chọn engine.
 */
/** (116) Người yêu cầu (`undefined` = không in; `null` = job của app, in `-`) và nguồn key của lần chạy. */
interface RunKey {
  requester?: number | null;
  keySource?: JobKeySource;
}

export type TranslateOutcome =
  | ({ kind: "ok"; jobId: number; segments: number; chars: number; engine: "called" | "skipped"; attempt: number; ms: number; outTokens?: number; provider: TranslationProviderId } & RunKey)
  | ({ kind: "retry"; jobId: number; reason: JobErrorCode; attempt: number; maxAttempts: number; nextSec: number; ms: number; provider?: TranslationProviderId } & RunKey)
  | ({ kind: "fail"; jobId: number; reason: JobErrorCode; attempt: number; maxAttempts: number; ms: number; provider?: TranslationProviderId } & RunKey)
  | ({ kind: "wait"; jobId: number; reason: JobErrorCode; nextSec: number; provider?: TranslationProviderId } & RunKey)
  | ({ kind: "skip"; jobId: number; reason: "closed" | "missing" | "unlistened" | "translated" } & Pick<RunKey, "requester">)
  | ({ kind: "cancel"; jobId: number; ms: number; provider: TranslationProviderId } & RunKey)
  | { kind: "storage"; sqliteCode?: number }
  | { kind: "internal" };

const providerSuffix = (provider: TranslationProviderId | undefined, key: RunKey = {}): string =>
  (provider !== undefined ? ` provider=${provider}` : "") +
  (key.requester !== undefined ? ` requester=${key.requester ?? "-"}` : "") +
  (key.keySource !== undefined ? ` key=${key.keySource}` : "");

export function formatTranslateLine(o: TranslateOutcome): string {
  switch (o.kind) {
    case "ok":
      return `[translate] OK job=${o.jobId} segments=${o.segments} chars=${o.chars} engine=${o.engine} attempt=${o.attempt} ms=${o.ms}${o.outTokens !== undefined ? ` outTokens=${o.outTokens}` : ""}${providerSuffix(o.provider, o)}`;
    case "retry":
      return `[translate] RETRY job=${o.jobId} reason=${o.reason} attempt=${o.attempt}/${o.maxAttempts} next=${o.nextSec}s ms=${o.ms}${providerSuffix(o.provider, o)}`;
    case "fail":
      return `[translate] FAIL job=${o.jobId} reason=${o.reason} attempt=${o.attempt}/${o.maxAttempts} ms=${o.ms}${providerSuffix(o.provider, o)}`;
    case "wait":
      return `[translate] WAIT job=${o.jobId} reason=${o.reason} next=${o.nextSec}s${providerSuffix(o.provider, o)}`;
    case "skip":
      return `[translate] SKIP job=${o.jobId} reason=${o.reason}${providerSuffix(undefined, { ...(o.requester !== undefined ? { requester: o.requester } : {}) })}`;
    case "cancel":
      return `[translate] CANCEL job=${o.jobId} ms=${o.ms}${providerSuffix(o.provider, o)}`;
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
