import { useEffect, useSyncExternalStore } from "react";
import type { BoardDto } from "./api.ts";
import { dockStore } from "./board-stores.ts";

/** Sau "Hoàn tác": bảng đọc lại đã có thứ vừa lấy về thì đưa focus tới nút ⋯ của nó, trừ khi người dùng đã sang chỗ khác. */
export function useRestoredFocus(board: BoardDto | null): void {
  const { focus } = useSyncExternalStore(dockStore.subscribe, dockStore.snapshot);
  useEffect(() => {
    if (focus === null || board === null) return;
    const task = focus.kind === "task" ? board.stickies.flatMap((s) => s.tasks).find((t) => t.id === focus.id) : undefined;
    const stickyId = focus.kind === "sticky" ? board.stickies.find((s) => s.id === focus.id)?.id : task?.stickyId;
    if (stickyId === undefined) return;
    dockStore.requestFocus(null);
    const active = document.activeElement;
    if (active !== document.body && !active?.closest('[data-testid="todo-dock"]')) return;
    const card = document.querySelector(`[data-sticky-id="${stickyId}"]`);
    const selector = task === undefined ? '[data-testid="todo-sticky-actions"]' : `[data-key="${task.clientKey}"] [data-testid="todo-task-actions"]`;
    // Việc đã xong có thể đang nằm trong phần gập: về ô ghi nhanh của sticky đó.
    (card?.querySelector<HTMLElement>(selector) ?? card?.querySelector<HTMLElement>('[data-testid="todo-quick-add"]'))?.focus();
  }, [board, focus]);
}
