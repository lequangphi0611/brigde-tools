/**
 * Đóng hiệu lực (013a, ADR-0021): issue đóng ⇔ đóng trên board đang xét VÀ trên mọi board khác đang tính
 * (project đang theo dõi, issue còn nằm trên board). Không có board khác thì bằng `closedHere`.
 */
export function effectiveClosed(closedHere: boolean, otherBoards: readonly { readonly closed: boolean }[]): boolean {
  return closedHere && otherBoards.every((o) => o.closed);
}
