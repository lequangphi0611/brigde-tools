import { useCallback, useEffect, useRef } from "react";
import type { StickyDto } from "./api.ts";
import { neighbourOf } from "./board-logic.ts";
import { dockStore } from "./board-stores.ts";
import { todoCopy } from "./copy.ts";

/**
 * Sticky đang mở form sửa mà biến mất khỏi bảng (bị xoá ở tab khác): form mất theo nên trang báo và đưa focus sang sticky kế (AC-29).
 * Trả hàm để `StickyCard` báo lúc mở, đóng form; thẻ bị gỡ thì KHÔNG báo đóng, để còn nhận ra ở đây.
 */
export function useStickyEditWatch(stickies: readonly StickyDto[] | null): (stickyId: number, editing: boolean) => void {
  const editing = useRef(new Set<number>());
  const previous = useRef<readonly number[]>([]);

  useEffect(() => {
    if (stickies === null) return;
    const before = previous.current;
    const after = stickies.map((s) => s.id);
    previous.current = after;
    // Hai form có thể mất trong cùng một lần đọc bảng: bỏ cả hai, báo một lần, focus tính từ sticky đầu tiên mất.
    const gone = [...editing.current].filter((id) => !after.includes(id));
    const [first] = gone;
    if (first === undefined) return;
    for (const id of gone) editing.current.delete(id);
    dockStore.report(todoCopy.stickyGone);
    // Đang gõ ở chỗ khác thì không kéo focus; bảng trống thì form tạo tự nhận focus khi hiện.
    if (document.activeElement !== document.body) return;
    const neighbour = neighbourOf(before, after, first);
    const card = neighbour === null ? null : document.querySelector(`[data-sticky-id="${neighbour}"]`);
    const target =
      card?.querySelector<HTMLElement>('[data-testid="todo-sticky-actions"]') ??
      card?.querySelector<HTMLElement>('[data-testid="todo-quick-add"]') ??
      document.querySelector<HTMLElement>('[data-testid="todo-sticky-name"]');
    target?.focus();
  }, [stickies]);

  return useCallback((stickyId, open) => {
    if (open) editing.current.add(stickyId);
    else editing.current.delete(stickyId);
  }, []);
}
