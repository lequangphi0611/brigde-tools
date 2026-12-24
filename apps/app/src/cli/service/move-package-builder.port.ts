import type { MoveManifest } from "./domain/move-package.ts";

/** Phần đưa vào gói: `file` niêm phong thẳng từ file gốc; `optional` không đọc được thì bỏ qua. */
export type PackPart = { readonly name: string; readonly file: string; readonly optional?: boolean } | { readonly name: string; readonly text: string };

export interface SealRequest {
  readonly packageDir: string;
  readonly header: Pick<MoveManifest, "name" | "createdAt" | "appVersion" | "commit">;
  readonly passphrase: string;
  readonly parts: readonly PackPart[];
}

/** File gói đã mang tên cuối cùng. */
export interface PublishedPackage {
  readonly file: string;
  readonly size: number;
  readonly sha256: string;
}

/**
 * Port: dựng gói chuyển máy trên đĩa (183, ADR-0074). Mọi phần dở nằm trong một thư mục cố định của bản cài hoặc mang đuôi `.partial`,
 * và chỉ chứa mã nguồn cùng dữ liệu đã niêm phong. Lỗi ghi ném nguyên lỗi hệ thống (có `code`).
 */
export interface MovePackageBuilder {
  /** Đường dẫn tương đối của các file mà `filter` nhận; không đi theo liên kết. */
  listSource(releaseDir: string, filter: (relativePath: string) => boolean): readonly string[];
  /** Xoá phần dở của lần đóng gói trước, hoặc của lần này. Idempotent. */
  removeLeftovers(installRoot: string, downloadsDir: string): void;
  /** Tạo thư mục gói `name`, chép `files` vào `source/` và `setup-mac.sh` ra gốc gói. Trả thư mục gói. */
  copySource(installRoot: string, name: string, releaseDir: string, files: readonly string[]): string;
  /** Niêm phong mọi phần rồi ghi bản kê. Trả tên các phần `optional` bị bỏ. */
  seal(request: SealRequest): Promise<readonly string[]>;
  /**
   * Nén thư mục gói thành `<downloadsDir>/<name>.tar.gz`; tên này chỉ xuất hiện khi file đã đủ.
   * `checkpoint` được gọi giữa các đoạn dài và ngay trước lúc đặt tên cuối; nó ném thì dừng, chưa có file nào mang tên đó.
   */
  publish(packageDir: string, downloadsDir: string, checkpoint: () => void): Promise<PublishedPackage>;
}
