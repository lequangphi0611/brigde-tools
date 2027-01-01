export interface TranslationCacheSize {
  /** Số đoạn dịch (một hàng của bộ đệm). */
  readonly entries: number;
  /** Cỡ chữ (byte) của bản dịch, không tính khoá. */
  readonly bytes: number;
}

/**
 * Port (231, ADR-0009): xem và xoá phần cũ của bộ đệm bản dịch. Tách khỏi `TranslationCache` của `core-translate` vì chỉ app này dọn. Đồng bộ.
 * `before` là ISO UTC; đoạn cũ là đoạn có lần dịch gần nhất trước đó. Ai được xoá và khi nào là việc của luật dọn bên Tracking (ADR-0089).
 */
export interface TranslationCacheCleanup {
  sizeOfOlder(before: string): TranslationCacheSize;
  /** `sourceHash` của các đoạn cũ, không trùng. */
  listOlder(before: string): string[];
  /** Xoá mọi đoạn cũ có `sourceHash` trong số đã cho; đoạn không cũ thì giữ. Gọi trong transaction. */
  deleteOlder(sourceHashes: readonly string[], before: string): TranslationCacheSize;
}
