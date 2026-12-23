/** Phần tử đang giữ focus đã biến mất (focus về body) hoặc vẫn nằm trong `container`: người dùng chưa đi chỗ khác, được phép dời focus. */
export function focusStayed(container: Element | null | undefined): boolean {
  const active = document.activeElement;
  return active === document.body || container?.contains(active) === true;
}
