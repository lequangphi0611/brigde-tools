export interface AutoMarkReadInput {
  /** Issue đã tải nội dung (issue chỉ có mốc không có nút đánh dấu). */
  readonly contentsLoaded: boolean;
  readonly unread: boolean;
  /** Người dùng vừa bấm "Đánh dấu chưa đọc" trong lượt xem này. */
  readonly suppressed: boolean;
  /** Tab đang hiện. */
  readonly visible: boolean;
  /** Người xem là admin (031): member không đổi trạng thái đọc của admin. */
  readonly isAdmin: boolean;
}

/** Có nên tự gửi "đã đọc" không: đang xem (tab hiện), issue chưa đọc, và người dùng không vừa chủ động đánh dấu chưa đọc. */
export function shouldAutoMarkRead({ contentsLoaded, unread, suppressed, visible, isAdmin }: AutoMarkReadInput): boolean {
  return contentsLoaded && unread && !suppressed && visible && isAdmin;
}
