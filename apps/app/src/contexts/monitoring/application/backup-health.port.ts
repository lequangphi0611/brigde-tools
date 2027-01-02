/** Lần sao lưu định kỳ gần nhất đã hỏng. */
export interface BackupFailure {
  /** Mã lý do, vd `low_disk`, `corrupt`. */
  readonly reason: string;
  /** Giờ (ISO UTC) của bản sao tốt gần nhất; `null` khi chưa có hoặc không biết. */
  readonly lastGoodAt: string | null;
}

/** Port: hỏi tình trạng sao lưu (227). Composition root cài bằng `PeriodicBackup`. Chỉ đọc bộ nhớ, nên trả lời được cả khi DB hỏng. */
export interface BackupHealth {
  /** `null` khi lần gần nhất tốt, hoặc chưa thử lần nào từ lúc app chạy. */
  failure(): BackupFailure | null;
}
