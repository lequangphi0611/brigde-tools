/** Người vừa xem ở trang của một người, để trang Lỗi đặt focus lại đúng link "Xem từng lần" khi quay về (225). Chỉ ở bộ nhớ. */
let viewed: string | null = null;

export const rememberViewed = (userId: string): void => {
  viewed = userId;
};

/** Đọc một lần. */
export function takeViewed(): string | null {
  const userId = viewed;
  viewed = null;
  return userId;
}
