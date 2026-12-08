import type { Clock } from "../../../shared/ports/clock.port.ts";
import { activeState, decideThrottle, recordFailure, type ThrottleDecision, type ThrottleState } from "../domain/login-throttle.ts";

/** Giới hạn đăng nhập sai trong bộ nhớ (029, D-7). Khoá = username (chữ thường) + địa chỉ client. */
export class LoginThrottle {
  private readonly states = new Map<string, ThrottleState>();

  constructor(private readonly clock: Clock) {}

  static keyOf(usernameKey: string, clientAddress: string): string {
    return `${usernameKey}\n${clientAddress}`;
  }

  check(key: string): ThrottleDecision {
    return decideThrottle(this.states.get(key) ?? null, this.clock.now().getTime());
  }

  recordFailure(key: string): void {
    const now = this.clock.now().getTime();
    this.prune(now);
    this.states.set(key, recordFailure(this.states.get(key) ?? null, now));
  }

  clear(key: string): void {
    this.states.delete(key);
  }

  /** Xoá mọi đếm (`/__test__/reset`). */
  reset(): void {
    this.states.clear();
  }

  private prune(now: number): void {
    for (const [key, state] of this.states) if (activeState(state, now) === null) this.states.delete(key);
  }
}
