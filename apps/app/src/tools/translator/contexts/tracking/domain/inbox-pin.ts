/**
 * Ghim ở Inbox (111, ADR-0050 "Bổ sung (111)"): trạng thái cá nhân theo (người xem, issue). Có bản ghi = đang ghim, vắng = không ghim.
 * `pinnedAt` là ISO UTC từ `Clock` lúc ghim **mới** (ghim lặp giữ giờ cũ). Khác "Pin" của 056 (neo tạm trong trang, không lưu).
 */
export interface InboxPin {
  readonly issueId: string;
  readonly pinnedAt: string;
}
