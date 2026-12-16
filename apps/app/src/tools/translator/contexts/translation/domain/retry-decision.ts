import type { JobErrorCode, JobKeySource } from "./translation-job.ts";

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
  | { readonly action: "wait"; readonly attempts: number; readonly nextAttemptAt: string; readonly lastError: "not_configured" | "key_rejected" | "rate_limited"; readonly delaySec: number }
  /** `attempts` chỉ có khi lần chạy không được tính (lỗi key, 116): giá trị phải lưu lại (trước lần chạy); vắng = giữ như claim đã cộng. */
  | { readonly action: "fail"; readonly lastError: JobErrorCode; readonly attempts?: number };

/**
 * Quyết định sau một lần dịch lỗi. `attempts` đã gồm lần vừa thử (claim đã cộng). `input_too_large` và `output_too_large` (121, chạm trần: thử lại cùng kết quả) → failed ngay;
 * `not_configured` → chờ `retryMaxDelaySec` và trừ lại lần thử (không bao giờ failed vì lý do này); còn lại thử lại tới `maxAttempts`.
 * (116, D-6) Lỗi key không bao giờ cộng lượt thử (`attempts` trả về = trước lần chạy): `key_unavailable` → failed ngay; `key_rejected`,
 * `rate_limited` theo `keySource` của lần chạy: `user` (key riêng của người yêu cầu) → failed ngay; còn lại (key của app, key chung) →
 * chờ `retryMaxDelaySec` như `not_configured`.
 */
export function retryDecision(error: JobErrorCode, attempts: number, policy: RetryPolicy, now: Date, keySource?: JobKeySource | null): RetryDecision {
  const at = (sec: number) => new Date(now.getTime() + sec * 1000).toISOString();
  const uncounted = Math.max(0, attempts - 1);
  if (error === "input_too_large" || error === "output_too_large") return { action: "fail", lastError: error };
  if (error === "key_unavailable") return { action: "fail", lastError: error, attempts: uncounted };
  if ((error === "key_rejected" || error === "rate_limited") && keySource === "user") return { action: "fail", lastError: error, attempts: uncounted };
  if (error === "not_configured" || error === "key_rejected" || error === "rate_limited") {
    const delaySec = policy.retryMaxDelaySec;
    return { action: "wait", attempts: uncounted, nextAttemptAt: at(delaySec), lastError: error, delaySec };
  }
  if (attempts >= policy.maxAttempts) return { action: "fail", lastError: error };
  const delaySec = retryDelaySec(attempts, policy);
  return { action: "retry", attempts, nextAttemptAt: at(delaySec), lastError: error, delaySec };
}

/** Lý do AI (`TranslationFailure.detail`, 070) mà LiteLLM trả khi từ chối key (401, 403) hoặc giới hạn key (429, hết hạn mức). */
const REJECTED_DETAILS: ReadonlySet<string> = new Set(["key_rejected", "access_denied"]);
const RATE_LIMITED_DETAIL = "rate_limited";

/**
 * (116, D-6) Phân loại lỗi của một lần chạy thành `JobErrorCode`. `process_failed` có `detail` `key_rejected`/`access_denied` →
 * `key_rejected`; `rate_limited` → `rate_limited`. `requesterKeyMissing` = luật `requester` của job không cho key nào lúc chạy (bộ chọn
 * engine trả translator ném `not_configured`, engine không được gọi) → `not_configured` thành `key_unavailable`. Còn lại giữ nguyên.
 */
export function classifyJobError(failure: { readonly reason: JobErrorCode; readonly detail?: string | undefined }, run: { readonly requesterKeyMissing: boolean }): JobErrorCode {
  if (failure.reason === "not_configured" && run.requesterKeyMissing) return "key_unavailable";
  if (failure.reason !== "process_failed" || failure.detail === undefined) return failure.reason;
  if (REJECTED_DETAILS.has(failure.detail)) return "key_rejected";
  if (failure.detail === RATE_LIMITED_DETAIL) return "rate_limited";
  return failure.reason;
}
