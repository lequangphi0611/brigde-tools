/**
 * Công tắc tự đếm ngày thiếu của nhánh fake (092 D-3, D-11): `ShortDayTracker` hỏi `autoRefresh` mỗi lần; mặc định TẮT (cả sau
 * `/__test__/reset`) để số lần đọc Jira của e2e 090/091 không đổi. `refreshes` = số lần làm mới đã xong và được ghi từ lần reset gần nhất
 * (thành công, lỗi đọc, cửa sổ rỗng). Chỉ composition root (nhánh fake) dựng.
 */
export class ReminderAutoRefreshSwitch {
  private on = false;
  private finished = 0;

  autoRefresh(): boolean {
    return this.on;
  }

  set(on: boolean): void {
    this.on = on;
  }

  /** `ShortDayTracker.onRefreshed`: một lần làm mới đã xong. */
  recordRefresh(): void {
    this.finished += 1;
  }

  state(): { readonly autoRefresh: boolean; readonly refreshes: number } {
    return { autoRefresh: this.on, refreshes: this.finished };
  }

  reset(): void {
    this.on = false;
    this.finished = 0;
  }
}
