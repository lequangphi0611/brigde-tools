/** Port: `dataDir` của máy mới lúc khôi phục (180, ADR-0074 mục 12). Dữ liệu dựng ở thư mục tạm cạnh đó rồi mới đổi tên một lần. */
export interface RestoreTarget {
  /** true khi `dataDir` không có, hoặc là thư mục rỗng. */
  isFree(dataDir: string): boolean;
  /** Xoá thư mục tạm của những lần chạy bị ngắt. */
  removeLeftovers(dataDir: string): void;
  /** Tạo thư mục tạm chỉ user hiện tại đọc được; trả đường dẫn. */
  createStaging(dataDir: string): string;
  /** Tạo thư mục chỉ user hiện tại đọc được, kể cả các thư mục cha còn thiếu. */
  ensurePrivateDir(dir: string): void;
  /** Đẩy thư mục tạm xuống đĩa rồi đổi tên thành `dataDir`. Ném khi `dataDir` đã có dữ liệu. */
  commit(staging: string, dataDir: string): void;
  /** Phiên bản DB; `null` = DB hỏng. Không để lại `-wal`, `-shm`. */
  schemaVersion(dbFile: string): number | null;
  /** Mã của khoá chủ trong `secretsDir`; `null` = không có hoặc không dùng được. */
  masterKeyId(secretsDir: string): string | null;
}
