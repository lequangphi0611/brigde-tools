/** Số đoạn dịch trong bộ đệm và cỡ chữ (byte) của chúng. */
export interface CachedTranslationsSize {
  readonly entries: number;
  readonly bytes: number;
}

/**
 * Port (231): bộ đệm bản dịch của Translation, chỉ phần mà việc dọn cần. Khai ở Tracking, lắp ở composition root trên adapter bộ đệm (cùng DB, đồng bộ).
 * "Cũ" là dịch trước `before` (ISO UTC). Dịch lại một đoạn thì tuổi tính lại từ đầu; dùng lại đoạn đó thì không.
 */
export interface CachedTranslations {
  /** Chỉ đọc: mọi đoạn cũ. */
  sizeOfOlder(before: string): CachedTranslationsSize;
  /** Chỉ đọc: khoá của các đoạn cũ, để xoá dần từng lô. Một khoá có thể ứng với nhiều đoạn (khác model hay phiên bản prompt). */
  listOlder(before: string): string[];
  /** Xoá các đoạn cũ trong số khoá đã cho; đoạn vừa được dịch lại thì giữ. Trả phần đã xoá. Gọi trong `UnitOfWork.run`. */
  deleteOlder(keys: readonly string[], before: string): CachedTranslationsSize;
}
