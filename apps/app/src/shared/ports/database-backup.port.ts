/** Lỗi sao lưu/khôi phục DB đã phân loại thành mã ngắn (`backup_exists`, `corrupt`, `busy`, `open_failed`, `write_failed`, …); không chứa đường dẫn. */
export class DatabaseBackupError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`database_backup:${code}`);
    this.name = "DatabaseBackupError";
    this.code = code;
  }
}

/**
 * Port: sao lưu/khôi phục `app.db` (adapter thật `SqliteDatabaseBackup`, `VACUUM INTO`). CLI `service` dùng khi app đã dừng (ADR-0027);
 * bản sao định kỳ gọi `snapshot` khi app đang mở DB (156, ADR-0062).
 * `schemaVersion` đọc `user_version` (mở chỉ đọc), null nếu không có file. `snapshot` ném `DatabaseBackupError`; bản sao đã qua `quick_check`.
 * `restore` xoá `-wal`/`-shm`, chép sang file tạm cùng thư mục rồi đổi tên đè `dbFile`.
 */
export interface DatabaseBackup {
  schemaVersion(dbFile: string): number | null;
  snapshot(dbFile: string, backupFile: string): { readonly schemaVersion: number };
  restore(backupFile: string, dbFile: string): void;
}
