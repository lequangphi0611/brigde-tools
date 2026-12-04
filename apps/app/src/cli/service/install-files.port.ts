/** Quyết định chép một mục theo đường dẫn tương đối so với gốc nguồn (phân tách `\`). Thuần, do domain cung cấp. */
export type CopyFilter = (relativePath: string) => boolean;

/**
 * Port: file hệ thống cho lệnh cài/vận hành (đồng bộ, như `loadAppConfig`). Mọi phương thức ghi/chép/xoá ném khi lỗi.
 * `readText` ném lỗi có `code` (`ENOENT` khi không có file) để khớp `loadAppConfig`; `readTextOrNull` trả null khi không có.
 */
export interface InstallFiles {
  ensureDir(dir: string): void;
  /** Chép đệ quy `from` vào `to`, bỏ mục mà `filter(relative)` trả false (bỏ cả cây nếu là thư mục). */
  copyTree(from: string, to: string, filter: CopyFilter): void;
  writeText(file: string, content: string): void;
  readText(file: string): string;
  readTextOrNull(file: string): string | null;
  exists(path: string): boolean;
  /** Tên mục trong thư mục; rỗng nếu thư mục không có. */
  listDir(dir: string): readonly string[];
  removeTree(dir: string): void;
}
