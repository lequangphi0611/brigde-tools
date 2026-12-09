import type { Clock } from "../../../shared/ports/clock.port.ts";
import { activeState, decideThrottle, LOGIN_THROTTLE_LIMIT, recordFailure, SIGNUP_THROTTLE_LIMIT, type ThrottleDecision, type ThrottleLimit, type ThrottleState } from "../domain/login-throttle.ts";

/** Trần số khoá giữ trong bộ nhớ: đầy thì dọn khoá hết hạn, vẫn đầy thì bỏ khoá cũ nhất. */
export const THROTTLE_MAX_KEYS = 10_000;

/** Giới hạn đăng nhập sai trong bộ nhớ (029, D-7). Khoá = username (chữ thường) + địa chỉ client. */
export class LoginThrottle {
  private readonly states = new Map<string, ThrottleState>();

  constructor(
    private readonly clock: Clock,
    private readonly maxKeys: number = THROTTLE_MAX_KEYS,
    private readonly limit: ThrottleLimit = LOGIN_THROTTLE_LIMIT,
  ) {}

  static keyOf(usernameKey: string, clientAddress: string): string {
    return `${usernameKey}\n${clientAddress}`;
  }

  check(key: string): ThrottleDecision {
    return decideThrottle(this.states.get(key) ?? null, this.clock.now().getTime(), this.limit);
  }

  /**
   * Giữ chỗ một lần thử TRƯỚC khi verify (chống request song song vượt giới hạn): bị chặn thì trả quyết định chặn,
   * không thì tính ngay một lần sai. Verify đúng thì gọi `clear(key)` để hoàn.
   */
  reserve(key: string): ThrottleDecision {
    const decision = this.check(key);
    if (decision.blocked) return decision;
    this.recordFailure(key);
    return decision;
  }

  recordFailure(key: string): void {
    const now = this.clock.now().getTime();
    const next = recordFailure(this.states.get(key) ?? null, now, this.limit);
    if (!this.states.has(key) && this.states.size >= this.maxKeys) {
      this.prune(now);
      while (this.states.size >= this.maxKeys) {
        const oldest = this.states.keys().next();
        if (oldest.done) break;
        this.states.delete(oldest.value);
      }
    }
    this.states.set(key, next);
  }

  /** Hoàn một lần giữ chỗ (verify đúng nhưng chưa coi là thành công, vd. đổi mật khẩu vướng chính sách). */
  release(key: string): void {
    const state = this.states.get(key);
    if (state === undefined) return;
    if (state.failures <= 1) this.states.delete(key);
    else this.states.set(key, { firstFailureAt: state.firstFailureAt, failures: state.failures - 1 });
  }

  /** Số khoá đang giữ (test). */
  get size(): number {
    return this.states.size;
  }

  clear(key: string): void {
    this.states.delete(key);
  }

  /** Xoá mọi đếm (`/__test__/reset`). */
  reset(): void {
    this.states.clear();
  }

  private prune(now: number): void {
    for (const [key, state] of this.states) if (activeState(state, now, this.limit) === null) this.states.delete(key);
  }
}

/**
 * Giới hạn tạo tài khoản qua link mời (059, D-5): 10 lần gửi form / 15 phút / địa chỉ client, tính cả lần thành công
 * (người gọi chỉ `reserve(address)`, không `clear`). Trong bộ nhớ; `reset()` cho `/__test__/reset`.
 */
export class SignupThrottle extends LoginThrottle {
  constructor(clock: Clock, maxKeys: number = THROTTLE_MAX_KEYS) {
    super(clock, maxKeys, SIGNUP_THROTTLE_LIMIT);
  }
}
