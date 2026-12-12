/**
 * Cổng một lô log mỗi người (096 D-8): đăng ký trong bộ nhớ tiến trình (đủ cho single-instance, ADR-0015), như khoá lượt chat. Trong lúc
 * lô của một người chạy: lô thứ hai, lưu nháp tay và bước áp của lượt chat trả `batch_in_progress`. Một thể hiện dùng chung, chỉ composition
 * root dựng.
 */
export class LogBatchGate {
  private readonly running = new Set<number>();

  /** `true` = đã vào (bên gọi phải `leave` trong `finally`); `false` = người này đang có lô khác. */
  tryEnter(userId: number): boolean {
    if (this.running.has(userId)) return false;
    this.running.add(userId);
    return true;
  }

  leave(userId: number): void {
    this.running.delete(userId);
  }

  isRunning(userId: number): boolean {
    return this.running.has(userId);
  }

  /** Harness `/__test__/reset`: làm rỗng cổng. */
  clear(): void {
    this.running.clear();
  }
}
