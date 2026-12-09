/** Cửa sổ trượt của số đo request/giây (052, D-10). */
export const RATE_WINDOW_MS = 60_000;

/** Request nào được đếm: `/api/*` trừ luồng đẩy `/api/events`; không tính `/__test__/*` và file tĩnh. */
export function shouldCountRequest(path: string): boolean {
  return path.startsWith("/api/") && path !== "/api/events";
}

/**
 * Đếm request `/api/*` trong cửa sổ trượt 60 giây theo đồng hồ đơn điệu của process (không theo `Clock` domain, để đồng hồ
 * giả của harness không làm sai số đo). Bộ nhớ O(số request trong cửa sổ), cắt mỗi lần ghi/đọc.
 */
export class RequestRateMeter {
  private readonly stamps: number[] = [];
  private head = 0;

  constructor(private readonly monotonicMs: () => number) {}

  record(): void {
    this.stamps.push(this.monotonicMs());
    this.trim();
  }

  /** Số request trong cửa sổ / 60. */
  requestsPerSecond(): number {
    this.trim();
    return (this.stamps.length - this.head) / (RATE_WINDOW_MS / 1000);
  }

  private trim(): void {
    const cutoff = this.monotonicMs() - RATE_WINDOW_MS;
    while (this.head < this.stamps.length && this.stamps[this.head]! <= cutoff) this.head++;
    if (this.head > 1024 && this.head * 2 > this.stamps.length) {
      this.stamps.splice(0, this.head);
      this.head = 0;
    }
  }
}
