/**
 * Ô tìm của Inbox có nhận link issue để mở không (117, UI-1; 192: thay ô "Mở issue bằng URL"). Admin: luôn (admin chưa có project đã bị guard 022 đưa đi). Member: chỉ khi
 * có ít nhất một board xem được; `noBoard` là "chưa biết có board": danh sách chưa tải xong, lỗi tải lần đầu, hoặc 0 board
 * (`translator-no-board`), để ô không đổi công dụng rồi lại mất (GATE 2 điểm 1).
 */
export function canOpenByLink({ isAdmin, noBoard }: { readonly isAdmin: boolean; readonly noBoard: boolean }): boolean {
  return isAdmin || !noBoard;
}
