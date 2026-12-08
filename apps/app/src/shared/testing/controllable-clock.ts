import type { Clock } from "../ports/clock.port.ts";

/** Đồng hồ điều khiển được cho test và harness `/__test__/clock` (kernel kỹ thuật, dùng chung mọi tool). */
export class ControllableClock implements Clock {
  static readonly INITIAL = "2026-12-01T03:00:00Z";
  private current = new Date(ControllableClock.INITIAL);
  now() {
    return new Date(this.current);
  }
  set(iso: string) {
    this.current = new Date(iso);
  }
  reset() {
    this.current = new Date(ControllableClock.INITIAL);
  }
}
