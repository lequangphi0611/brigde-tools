/** Cỡ của DB lúc này (228). Dung lượng tính bằng byte. */
export interface StorageSizesReading {
  /** Cỡ của file DB, không gồm file ghi tạm. */
  readonly totalBytes: number;
  /** Chỗ trống trong file, DB dùng lại được. */
  readonly freeBytes: number;
  /** Từng bảng, gồm cả chỉ mục của nó; `null` khi bản Node đang chạy không đo được (cũ hơn 22.16). */
  readonly tables: readonly { readonly table: string; readonly bytes: number }[] | null;
}

/** Port: đo cỡ DB. Đồng bộ, chỉ đọc; đọc mọi trang của file nên không gọi theo nhịp dày. */
export interface StorageSizes {
  read(): StorageSizesReading;
}
