import type { MoveManifest } from "./domain/move-package.ts";

/** Gói hỏng, bị sửa hoặc bị cắt cụt. Không kèm chi tiết để không lộ gì. */
export class MovePackageCorruptError extends Error {
  constructor() {
    super("package_corrupt");
    this.name = "MovePackageCorruptError";
  }
}

/** Gói đã mở bằng đúng mật khẩu, bản kê đã được xác thực. Gọi `close` khi xong để xoá khoá khỏi bộ nhớ. */
export interface UnlockedPackage {
  readonly manifest: MoveManifest;
  /** Đọc cả phần vào bộ nhớ (phần nhỏ). Ném `MovePackageCorruptError` khi không xác thực được. */
  readText(part: string): Promise<string>;
  /**
   * Mở theo luồng ra file mới `toFile` (0600, không ghi đè; thư mục cha phải có sẵn). Nội dung chỉ đáng tin khi lời hứa hoàn tất;
   * ném `MovePackageCorruptError` khi không xác thực được, lỗi ghi thì ném nguyên lỗi hệ thống.
   */
  extract(part: string, toFile: string): Promise<void>;
  close(): void;
}

export interface LockedPackage {
  /** Bản kê chưa xác thực. */
  readonly manifest: MoveManifest;
  /** `null` = mật khẩu sai. Ném `MovePackageCorruptError` khi mật khẩu đúng mà bản kê bị sửa. */
  unlock(passphrase: string): Promise<UnlockedPackage | null>;
}

/** Port: đọc gói chuyển máy (180, ADR-0076). */
export interface MovePackageReader {
  /** `null` = thư mục không phải gói. Ném `MovePackageCorruptError` khi bản kê sai dạng, thiếu file hoặc sai cỡ. */
  open(packageDir: string): LockedPackage | null;
}
