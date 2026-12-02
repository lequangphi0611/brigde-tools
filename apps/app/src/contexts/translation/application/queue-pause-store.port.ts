/** Port: tạm dừng hàng đợi dịch (006b, ADR-0020). Bền qua khởi động lại. Đồng bộ. */
export interface QueuePauseStore {
  isPaused(): boolean;
  setPaused(paused: boolean): void;
}
