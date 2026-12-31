/**
 * Cổng một lô log mỗi người (096 D-8): đăng ký trong bộ nhớ tiến trình (đủ cho single-instance, ADR-0015), như khoá lượt chat. Trong lúc
 * lô của một người chạy: lô thứ hai, lưu nháp tay và bước áp của lượt chat trả `batch_in_progress`. Một thể hiện dùng chung, chỉ composition
 * root dựng.
 */
export class LogBatchGate {
  private readonly running = new Set<number>();
  /** 206: phiên bản nháp trước lô của các ngày đang được ghi, theo người. */
  private readonly hidden = new Map<number, Map<string, number>>();

  /** `true` = đã vào (bên gọi phải `leave` trong `finally`); `false` = người này đang có lô khác. */
  tryEnter(userId: number): boolean {
    if (this.running.has(userId)) return false;
    this.running.add(userId);
    return true;
  }

  leave(userId: number): void {
    this.running.delete(userId);
    this.hidden.delete(userId);
  }

  /** (206) Lô đang chạy sắp đổi nháp của ngày: tới khi nhả cổng, người đọc thấy `version` (phiên bản trước lô). */
  hideVersion(userId: number, date: string, version: number): void {
    if (!this.running.has(userId)) return;
    const days = this.hidden.get(userId) ?? new Map<string, number>();
    this.hidden.set(userId, days.set(date, version));
  }

  /** (206) Phiên bản người đọc được thấy; `current` khi không lô nào đang đổi ngày đó. */
  publishedVersion(userId: number, date: string, current: number): number {
    return this.hidden.get(userId)?.get(date) ?? current;
  }

  isRunning(userId: number): boolean {
    return this.running.has(userId);
  }

  /** Harness `/__test__/reset`: làm rỗng cổng. */
  clear(): void {
    this.running.clear();
    this.hidden.clear();
  }
}
