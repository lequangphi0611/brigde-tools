/**
 * Người dùng **chủ động** đăng xuất trong tab này (khác phiên hết hạn). Tool giữ dữ liệu ngoài query cache (vd. hàng chờ ghi nhanh của
 * Todo) đăng ký để bỏ nó ngay, trước khi người khác đăng nhập trong cùng tab.
 */
const listeners = new Set<() => void>();

export function onSignOut(listener: () => void): void {
  listeners.add(listener);
}

export function notifySignOut(): void {
  for (const listener of listeners) listener();
}
