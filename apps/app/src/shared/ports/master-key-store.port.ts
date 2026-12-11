/**
 * Khoá chủ (067, ADR-0040; dời xuống kernel ở 087, ADR-0043): 32 byte ngẫu nhiên, nằm ngoài `app.db` và `backups\`.
 * MỘT khoá chủ cho mọi loại bí mật của app (AI, sau này Jira PAT); mất khoá chủ thì mọi loại cần nhập lại.
 */
export interface MasterKey {
  /** 8 hex đầu sha256 của khoá (không lộ khoá); ghi trong mỗi giá trị niêm phong. */
  readonly keyId: string;
  readonly bytes: Uint8Array;
}

export type MasterKeyRead = { readonly ok: true; readonly key: MasterKey } | { readonly ok: false; readonly reason: "missing" | "invalid" };

export interface MasterKeyEnsured {
  readonly key: MasterKey;
  /** Vừa tạo khoá mới trong lần gọi này. */
  readonly created: boolean;
  /** Vừa dời một file khoá sai định dạng sang chỗ khác trong lần gọi này. */
  readonly setAside: boolean;
}

/** Lỗi ghi khoá chủ (đĩa, quyền). `code` là mã errno (hoặc `unknown`); thông điệp không chứa đường dẫn hay khoá. */
export class MasterKeyStoreError extends Error {
  constructor(readonly code: string) {
    super(`master_key_store_error:${code}`);
    this.name = "MasterKeyStoreError";
  }
}

/**
 * Port giữ khoá chủ. Đồng bộ. Không cache: mỗi lần gọi đọc lại nguồn (khôi phục khoá từ bản sao riêng có hiệu lực ngay).
 */
export interface MasterKeyStore {
  /** Không ném cho ca dự kiến: thiếu hoặc sai định dạng trả `{ ok: false }`. */
  read(): MasterKeyRead;
  /**
   * Trả khoá dùng được; tạo mới nếu chưa có (không bao giờ ghi đè khoá đang dùng được); file sai định dạng bị dời đi, không xoá.
   * Ném `MasterKeyStoreError` khi không ghi được.
   */
  ensure(): MasterKeyEnsured;
}
