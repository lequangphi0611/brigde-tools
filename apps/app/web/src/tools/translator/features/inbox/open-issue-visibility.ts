/**
 * Ô "Mở issue bằng URL" có hiện ở Inbox không (117, UI-1). Admin: luôn (admin chưa có project đã bị guard 022 đưa đi). Member: chỉ khi
 * có ít nhất một board xem được; `noBoard` là "chưa biết có board": danh sách chưa tải xong, lỗi tải lần đầu, hoặc 0 board
 * (`translator-no-board`), để form không hiện rồi mất (GATE 2 điểm 1).
 */
export function showOpenIssueForm({ isAdmin, noBoard }: { readonly isAdmin: boolean; readonly noBoard: boolean }): boolean {
  return isAdmin || !noBoard;
}
