/** Giới hạn đăng nhập sai (029, D-7): hàm quyết định thuần theo mili giây epoch. Tham số hoá từ 059 (D-5). */
export const THROTTLE_MAX_FAILURES = 5;
export const THROTTLE_WINDOW_MS = 15 * 60 * 1000;

/** Giới hạn: tối đa `maxAttempts` lần trong cửa sổ `windowMs` kể từ lần đầu. */
export interface ThrottleLimit {
  readonly maxAttempts: number;
  readonly windowMs: number;
}

/** Đăng nhập sai: 5 lần / 15 phút (mặc định của mọi hàm dưới). */
export const LOGIN_THROTTLE_LIMIT: ThrottleLimit = { maxAttempts: THROTTLE_MAX_FAILURES, windowMs: THROTTLE_WINDOW_MS };
/** Tạo tài khoản qua link mời (059, D-5): 10 lần gửi form / 15 phút. */
export const SIGNUP_THROTTLE_LIMIT: ThrottleLimit = { maxAttempts: 10, windowMs: THROTTLE_WINDOW_MS };

/** Trạng thái của một khoá (username + địa chỉ); `null` = chưa có lần sai nào trong cửa sổ. */
export interface ThrottleState {
  readonly firstFailureAt: number;
  readonly failures: number;
}

export type ThrottleDecision = { readonly blocked: false } | { readonly blocked: true; readonly retryAfterSec: number };

const windowEnd = (state: ThrottleState, limit: ThrottleLimit): number => state.firstFailureAt + limit.windowMs;

/** Trạng thái còn hiệu lực tại `now` (cửa sổ hết thì coi như chưa có). */
export function activeState(state: ThrottleState | null, now: number, limit: ThrottleLimit = LOGIN_THROTTLE_LIMIT): ThrottleState | null {
  return state !== null && now < windowEnd(state, limit) ? state : null;
}

export function decideThrottle(state: ThrottleState | null, now: number, limit: ThrottleLimit = LOGIN_THROTTLE_LIMIT): ThrottleDecision {
  const active = activeState(state, now, limit);
  if (active === null || active.failures < limit.maxAttempts) return { blocked: false };
  return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((windowEnd(active, limit) - now) / 1000)) };
}

export function recordFailure(state: ThrottleState | null, now: number, limit: ThrottleLimit = LOGIN_THROTTLE_LIMIT): ThrottleState {
  const active = activeState(state, now, limit);
  return active === null ? { firstFailureAt: now, failures: 1 } : { firstFailureAt: active.firstFailureAt, failures: active.failures + 1 };
}
