/** Giới hạn đăng nhập sai (029, D-7): hàm quyết định thuần theo mili giây epoch. */
export const THROTTLE_MAX_FAILURES = 5;
export const THROTTLE_WINDOW_MS = 15 * 60 * 1000;

/** Trạng thái của một khoá (username + địa chỉ); `null` = chưa có lần sai nào trong cửa sổ. */
export interface ThrottleState {
  readonly firstFailureAt: number;
  readonly failures: number;
}

export type ThrottleDecision = { readonly blocked: false } | { readonly blocked: true; readonly retryAfterSec: number };

const windowEnd = (state: ThrottleState): number => state.firstFailureAt + THROTTLE_WINDOW_MS;

/** Trạng thái còn hiệu lực tại `now` (cửa sổ hết thì coi như chưa có). */
export function activeState(state: ThrottleState | null, now: number): ThrottleState | null {
  return state !== null && now < windowEnd(state) ? state : null;
}

export function decideThrottle(state: ThrottleState | null, now: number): ThrottleDecision {
  const active = activeState(state, now);
  if (active === null || active.failures < THROTTLE_MAX_FAILURES) return { blocked: false };
  return { blocked: true, retryAfterSec: Math.max(1, Math.ceil((windowEnd(active) - now) / 1000)) };
}

export function recordFailure(state: ThrottleState | null, now: number): ThrottleState {
  const active = activeState(state, now);
  return active === null ? { firstFailureAt: now, failures: 1 } : { firstFailureAt: active.firstFailureAt, failures: active.failures + 1 };
}
