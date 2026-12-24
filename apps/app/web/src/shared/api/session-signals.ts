/**
 * Tín hiệu người dùng **chủ động** đăng nhập / đăng xuất trong tab này (phiên hết hạn không phát gì). Tool giữ dữ liệu ngoài query cache
 * (vd. hàng chờ ghi nhanh của Todo) đăng ký để bỏ dữ liệu của người trước ngay, kể cả khi trang của tool chưa được mở.
 */
const signOutListeners = new Set<() => void>();
const signInListeners = new Set<(username: string) => void>();

export function onSignOut(listener: () => void): void {
  signOutListeners.add(listener);
}

export function notifySignOut(): void {
  for (const listener of signOutListeners) listener();
}

export function onSignIn(listener: (username: string) => void): void {
  signInListeners.add(listener);
}

export function notifySignIn(username: string): void {
  for (const listener of signInListeners) listener(username);
}
