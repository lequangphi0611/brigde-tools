/** Phần tử đang giữ focus đã biến mất (focus về body) hoặc vẫn nằm trong `container`: người dùng chưa đi chỗ khác, được phép dời focus. */
export function focusStayed(container: Element | null | undefined): boolean {
  const active = document.activeElement;
  return active === document.body || container?.contains(active) === true;
}

const card = (stickyId: number): HTMLElement | null => document.querySelector(`[data-sticky-id="${stickyId}"]`);

/** Phần tử của một dòng việc trong sticky `stickyId`. */
export const inRow = (stickyId: number, clientKey: string, testId: string): HTMLElement | null | undefined =>
  card(stickyId)?.querySelector<HTMLElement>(`[data-key="${clientKey}"] [data-testid="${testId}"]`);

/** ⋯ của một dòng việc; dòng đang gập hay đang sửa thì ô ghi nhanh của sticky chứa nó (157). */
export function focusRowActions({ stickyId, clientKey }: { readonly stickyId: number; readonly clientKey: string }): void {
  (inRow(stickyId, clientKey, "todo-task-actions") ?? card(stickyId)?.querySelector<HTMLElement>('[data-testid="todo-quick-add"]'))?.focus();
}

/** "Từ: …": về dòng việc gốc, ở nút tiến độ; đang mở ô sửa thì ô sửa hoặc ô tick (157). */
export function goToParentRow({ stickyId, clientKey }: { readonly stickyId: number; readonly clientKey: string }): void {
  const at = (testId: string): HTMLElement | null | undefined => inRow(stickyId, clientKey, testId);
  (at("todo-task-progress") ?? at("todo-task-edit-input") ?? at("todo-task-due-input") ?? at("todo-task-toggle"))?.focus();
}

/** Nút tiến độ: đưa sticky con vào khung nhìn, con trỏ ở ô ghi nhanh (157). */
export function goToSticky(stickyId: number): void {
  const sticky = card(stickyId);
  sticky?.querySelector<HTMLElement>('[data-testid="todo-quick-add"]')?.focus();
  sticky?.scrollIntoView({ block: "nearest" });
}

/**
 * Chỗ focus của thứ vừa lấy lại: nút `selector` trong thẻ sticky, không thấy (đang gập) thì ô ghi nhanh. Không có thẻ vì nằm ở chỗ ẩn (158)
 * thì nút "Hiện lại" của khay.
 */
export function restoredElement(page: ParentNode, stickyId: number, selector: string): HTMLElement | null {
  const sticky = page.querySelector(`[data-sticky-id="${stickyId}"]`);
  if (sticky === null) return page.querySelector<HTMLElement>('[data-testid="todo-child-show"]');
  return sticky.querySelector<HTMLElement>(selector) ?? sticky.querySelector<HTMLElement>('[data-testid="todo-quick-add"]');
}

/** Sau "Lấy lại cách xếp cũ" (159) nút bấm mất theo câu: focus còn ở khay thì về nút đổi kiểu bảng. */
export function focusLayoutToggle(): void {
  if (focusStayed(document.querySelector('[data-testid="todo-dock"]'))) document.querySelector<HTMLElement>('[data-testid="todo-layout-toggle"]')?.focus();
}
