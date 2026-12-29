/**
 * Cổng đọc file transcript Claude Code (200, ADR-0080). **Chỉ đọc**: không có thao tác ghi, đổi tên hay xoá.
 * Lỗi là `SessionFileError` chỉ mang mã: thông điệp của hệ điều hành có đường dẫn nên không được đi qua cổng.
 */
export type SessionFileErrorCode = "not_found" | "no_access" | "timeout" | "io_error";

export class SessionFileError extends Error {
  readonly code: SessionFileErrorCode;
  constructor(code: SessionFileErrorCode) {
    super(code);
    this.name = "SessionFileError";
    this.code = code;
  }
}

export interface SessionDirEntry {
  readonly name: string;
  /** `link`: symlink hay junction; người gọi không đi theo. */
  readonly kind: "file" | "directory" | "link" | "other";
}

export interface SessionFileInfo {
  readonly size: number;
  readonly mtimeMs: number;
}

export interface SessionFileCallOptions {
  /** Hạn của **một** thao tác (mở, đọc một khối, liệt kê); quá hạn ném `timeout`. */
  readonly timeoutMs: number;
}

export interface SessionFiles {
  /** Liệt kê một thư mục, không đệ quy. Không phải thư mục cũng là `not_found`. */
  list(dir: string, options: SessionFileCallOptions): Promise<readonly SessionDirEntry[]>;
  info(file: string, options: SessionFileCallOptions): Promise<SessionFileInfo>;
  /** Đọc từ đầu tới cuối file theo khối. Dừng vòng lặp giữa chừng thì file được đóng. */
  read(file: string, options: SessionFileCallOptions): AsyncIterable<Uint8Array>;
}
