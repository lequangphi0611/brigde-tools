import type { StickySpot } from "./api.ts";

/** Chỗ đang thấy của mọi sticky trên bảng, tính từ góc trên trái của bảng. Server không biết chiều cao thẻ nên web đo. */
export function measureSpots(board: HTMLElement): StickySpot[] {
  const origin = board.getBoundingClientRect();
  return Array.from(board.querySelectorAll<HTMLElement>(':scope > [data-testid="todo-sticky"]'), (card) => {
    const box = card.getBoundingClientRect();
    return { stickyId: Number(card.dataset.stickyId), x: Math.max(0, Math.round(box.left - origin.left)), y: Math.max(0, Math.round(box.top - origin.top)) };
  });
}

/** Bề ngang bảng đang thấy: phần trong của vùng cuộn (cha của bảng), không tính đệm. */
export function visibleWidth(scroll: HTMLElement): number {
  const style = getComputedStyle(scroll);
  return scroll.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}
