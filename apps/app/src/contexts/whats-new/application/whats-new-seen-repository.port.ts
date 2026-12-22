/**
 * Dấu đã xem Có gì mới (125, D-5; ADR-0059 mục 10): một dấu mỗi (tài khoản, đợt), không giờ xem, đánh dấu chỉ tiến. Đồng bộ (SQLite).
 * Mọi phương thức chỉ nhận **một** tài khoản (người gọi luôn là người dùng hiện tại): không đọc theo đợt, không liệt kê người, để không
 * có đường nào biết ai đã xem.
 */
export interface WhatsNewSeenRepository {
  /** Id các đợt tài khoản này đã đánh dấu (kể cả đợt không còn trong danh sách đợt). Chưa có → rỗng. */
  seenBatchIds(userId: number): ReadonlySet<string>;
  /** Ghi dấu cho các đợt. Idempotent: đợt đã có dấu giữ nguyên, id trùng trong mảng được gộp, mảng rỗng không làm gì. Gọi trong `UnitOfWork.run`. */
  markSeen(userId: number, batchIds: readonly string[]): void;
}
