import type { JobErrorCode } from "./translation-job.ts";

export interface RetryPolicy {
  readonly maxAttempts: number;
  readonly retryBaseDelaySec: number;
  readonly retryMaxDelaySec: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 1800 };

/** `delay(n) = min(base × 2^(n−1), max)` giây, n = số lần đã thử (≥ 1). */
export function retryDelaySec(attempts: number, policy: RetryPolicy): number {
  return Math.min(policy.retryBaseDelaySec * 2 ** (attempts - 1), policy.retryMaxDelaySec);
}

export type RetryDecision =
  | { readonly action: "retry"; readonly attempts: number; readonly nextAttemptAt: string; readonly lastError: JobErrorCode; readonly delaySec: number }
  | { readonly action: "wait"; readonly attempts: number; readonly nextAttemptAt: string; readonly lastError: "not_configured"; readonly delaySec: number }
  | { readonly action: "fail"; readonly lastError: JobErrorCode };

/**
 * Quyết định sau một lần dịch lỗi. `attempts` đã gồm lần vừa thử (claim đã cộng). `input_too_large` và `output_too_large` (121, chạm trần: thử lại cùng kết quả) → failed ngay;
 * `not_configured` → chờ `retryMaxDelaySec` và trừ lại lần thử (không bao giờ failed vì lý do này); còn lại thử lại tới `maxAttempts`.
 */
export function retryDecision(error: JobErrorCode, attempts: number, policy: RetryPolicy, now: Date): RetryDecision {
  const at = (sec: number) => new Date(now.getTime() + sec * 1000).toISOString();
  if (error === "input_too_large" || error === "output_too_large") return { action: "fail", lastError: error };
  if (error === "not_configured") {
    const delaySec = policy.retryMaxDelaySec;
    return { action: "wait", attempts: Math.max(0, attempts - 1), nextAttemptAt: at(delaySec), lastError: error, delaySec };
  }
  if (attempts >= policy.maxAttempts) return { action: "fail", lastError: error };
  const delaySec = retryDelaySec(attempts, policy);
  return { action: "retry", attempts, nextAttemptAt: at(delaySec), lastError: error, delaySec };
}
