import type { SlackCallFailure, SlackResult } from "../../../shared/ports/slack-gateway.port.ts";

/**
 * Gọi Slack có chờ khi bị giới hạn tần suất và có trần thời gian tổng (145 AC-11, AC-11b). Dùng chung cho lệnh đo và (151) tạo memo.
 * - 429 / `ratelimited`: chờ `Retry-After` giây (thiếu thì 30, trần 120), gọi lại tối đa 3 lần cho một lời gọi.
 * - Hết hạn tổng hoặc người dùng huỷ: không gửi thêm request; lần chờ sẽ vượt hạn thì dừng luôn, không chờ.
 */
export const RATE_LIMIT_DEFAULT_SEC = 30;
export const RATE_LIMIT_MAX_SEC = 120;
export const RATE_LIMIT_MAX_RETRIES = 3;

/** Chờ `ms`; xong sớm (không ném) khi `signal` bị huỷ. */
export type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

export type ReadStop = "deadline" | "aborted" | "page_cap";

export type ReadResult<T> =
  | { readonly kind: "ok"; readonly value: T }
  | { readonly kind: "failed"; readonly failure: SlackCallFailure }
  | { readonly kind: "stopped"; readonly reason: ReadStop };

export interface RateLimitStats {
  rateLimited: number;
  maxRetryAfterSec: number;
  waitedMs: number;
  calls: number;
}

export interface SlackCallBudgetDeps {
  readonly wait: Wait;
  /** Mốc ms đơn điệu (vd `performance.now`). */
  readonly now: () => number;
  /** Mốc `now()` hết hạn tổng. */
  readonly deadline: number;
  /** Huỷ bởi người dùng (Ctrl+C). */
  readonly signal: AbortSignal;
}

export class SlackCallBudget {
  readonly stats: RateLimitStats = { rateLimited: 0, maxRetryAfterSec: 0, waitedMs: 0, calls: 0 };

  constructor(private readonly deps: SlackCallBudgetDeps) {}

  get signal(): AbortSignal {
    return this.deps.signal;
  }

  /** Lý do không được gửi thêm request, hoặc `null`. */
  stopReason(): ReadStop | null {
    if (this.deps.signal.aborted) return "aborted";
    if (this.deps.now() >= this.deps.deadline) return "deadline";
    return null;
  }

  /** Thời gian còn lại tới hạn tổng (ms, ≥ 0). */
  remainingMs(): number {
    return Math.max(0, this.deps.deadline - this.deps.now());
  }

  async call<T>(send: () => Promise<SlackResult<T>>): Promise<ReadResult<T>> {
    for (let attempt = 0; ; attempt++) {
      const stop = this.stopReason();
      if (stop) return { kind: "stopped", reason: stop };
      this.stats.calls++;
      const r = await send();
      if (r.ok) return { kind: "ok", value: r.value };
      if (this.deps.signal.aborted) return { kind: "stopped", reason: "aborted" };
      // Request bị cắt vì chạm hạn tổng (timeout của lời gọi = thời gian còn lại): là hết hạn, không phải Slack chậm.
      if (r.failure.kind === "unreachable" && r.failure.reason === "timeout" && this.stopReason() === "deadline") return { kind: "stopped", reason: "deadline" };
      if (r.failure.kind !== "rate_limited") return { kind: "failed", failure: r.failure };
      this.stats.rateLimited++;
      const sec = Math.min(r.failure.retryAfterSec ?? RATE_LIMIT_DEFAULT_SEC, RATE_LIMIT_MAX_SEC);
      this.stats.maxRetryAfterSec = Math.max(this.stats.maxRetryAfterSec, sec);
      if (attempt >= RATE_LIMIT_MAX_RETRIES) return { kind: "failed", failure: r.failure };
      if (this.deps.now() + sec * 1000 >= this.deps.deadline) return { kind: "stopped", reason: "deadline" };
      const before = this.deps.now();
      await this.deps.wait(sec * 1000, this.deps.signal);
      this.stats.waitedMs += Math.max(0, Math.round(this.deps.now() - before));
    }
  }
}
