/** Quyết định chép một mục theo đường dẫn tương đối so với gốc nguồn (phân tách `\`). Thuần, do domain cung cấp. */
export type CopyFilter = (relativePath: string) => boolean;

export interface FileStat {
  readonly mtimeMs: number;
  readonly size: number;
  readonly isFile: boolean;
}

/**
 * Port: file hệ thống cho lệnh cài/vận hành (đồng bộ, như `loadAppConfig`). Mọi phương thức ghi/chép/xoá ném khi lỗi.
 * `readText` ném lỗi có `code` (`ENOENT` khi không có file) để khớp `loadAppConfig`; `readTextOrNull` trả null khi không có.
 */
export interface InstallFiles {
  ensureDir(dir: string): void;
  /** Chép đệ quy `from` vào `to`, bỏ mục mà `filter(relative)` trả false (bỏ cả cây nếu là thư mục). */
  copyTree(from: string, to: string, filter: CopyFilter): void;
  /** `mode` (179): file mang đúng quyền này trước khi có nội dung, kể cả khi file cũ rộng quyền hơn. */
  writeText(file: string, content: string, mode?: number): void;
  readText(file: string): string;
  readTextOrNull(file: string): string | null;
  exists(path: string): boolean;
  /** Tên mục trong thư mục; rỗng nếu thư mục không có. */
  listDir(dir: string): readonly string[];
  removeTree(dir: string): void;
  /** null nếu không có. `isFile` false = thư mục. */
  stat(path: string): FileStat | null;
  copyFile(from: string, to: string): void;
  /** Idempotent: file không có → không lỗi. */
  removeFile(file: string): void;
}
