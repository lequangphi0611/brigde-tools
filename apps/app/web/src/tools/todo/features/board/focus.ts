/** Phần tử đang giữ focus đã biến mất (focus về body) hoặc vẫn nằm trong `container`: người dùng chưa đi chỗ khác, được phép dời focus. */
export function focusStayed(container: Element | null | undefined): boolean {
  const active = document.activeElement;
  return active === document.body || container?.contains(active) === true;
}

const card = (stickyId: number): HTMLElement | null => document.querySelector(`[data-sticky-id="${stickyId}"]`);

/** Phần tử của một dòng việc trong sticky `stickyId`. */
export const inRow = (stickyId: number, clientKey: string, testId: string): HTMLElement | null | undefined =>
  card(stickyId)?.querySelector<HTMLElement>(`[data-key="${clientKey}"] [data-testid="${testId}"]`);

/** Nút tiến độ: đưa sticky con vào khung nhìn, con trỏ ở ô ghi nhanh (157). */
export function goToSticky(stickyId: number): void {
  const sticky = card(stickyId);
  sticky?.querySelector<HTMLElement>('[data-testid="todo-quick-add"]')?.focus();
  sticky?.scrollIntoView({ block: "nearest" });
}
