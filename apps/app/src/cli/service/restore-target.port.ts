/** Port: `dataDir` của máy mới lúc khôi phục (180, ADR-0076 mục 12). Dữ liệu dựng ở thư mục tạm cạnh đó rồi mới đổi tên một lần. */
export interface RestoreTarget {
  /** `dataDir` là symlink tới một thư mục thì trả thư mục thật, vì không đổi tên lên symlink được; còn lại giữ nguyên. */
  followLink(dataDir: string): string;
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
  /** Process bị dừng bằng tín hiệu (Ctrl+C, đóng Terminal) thì xoá `file` đang có bản rõ rồi mới thoát. Trả hàm thôi canh. */
  guardPlaintext(file: string): () => void;
  /** Thay nội dung file 0600 trọn vẹn: ngắt ở đâu cũng còn bản cũ hoặc bản mới, không có file rỗng. */
  replacePrivateText(file: string, text: string): void;
  /** Phiên bản DB; `null` = DB hỏng. Không để lại `-wal`, `-shm`. */
  schemaVersion(dbFile: string): number | null;
  /** Mã của khoá chủ trong `secretsDir`; `null` = không có hoặc không dùng được. */
  masterKeyId(secretsDir: string): string | null;
}
