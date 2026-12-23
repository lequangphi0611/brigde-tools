/**
 * Trạng thái sao lưu (`BackupStatus`, 156, ADR-0062) khi lần thử gần nhất **lỗi**; không lỗi (hoặc chưa thử) là `null`.
 * Chỉ giữ trong bộ nhớ: khởi động lại thì biết lại sau lượt kiểm đầu.
 */
export interface BackupStatus {
  /** `corrupt` | `low_disk` | `busy` | `open_failed` | `write_failed` | `internal` (app fake nhận chuỗi bất kỳ). */
  readonly reason: string;
  /** Giờ ISO UTC của bản sao định kỳ gần nhất; null khi chưa có bản nào. */
  readonly lastGoodAt: string | null;
  /** Đường dẫn đầy đủ của `<dataDir>/backups`; null khi không biết. */
  readonly folder: string | null;
}
