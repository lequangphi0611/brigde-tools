import type { Spot, StickySpot } from "./api.ts";
import { CHILD_CLEARANCE, clearanceOfBar, MAX_SPOT, TOPIC_CLEARANCE, type Obstacle } from "./free-board.ts";

const onBoard = (n: number): number => Math.min(MAX_SPOT, Math.max(0, Math.round(n)));

/** Chỗ đang thấy của mọi sticky trên bảng, tính từ góc trên trái của bảng. Server không biết chiều cao thẻ nên web đo. */
export function measureSpots(board: HTMLElement): StickySpot[] {
  const origin = board.getBoundingClientRect();
  return Array.from(board.querySelectorAll<HTMLElement>(':scope > [data-testid="todo-sticky"]'), (card) => {
    const box = card.getBoundingClientRect();
    return { stickyId: Number(card.dataset.stickyId), x: onBoard(box.left - origin.left), y: onBoard(box.top - origin.top) };
  });
}

/** Bề ngang bảng đang thấy: phần trong của vùng cuộn (cha của bảng), không tính đệm. */
export function visibleWidth(scroll: HTMLElement): number {
  const style = getComputedStyle(scroll);
  return scroll.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}

/** Các sticky đang hiện, với phần dải tên đo thật; dải đang là form sửa thì dùng hằng số. */
export function measureObstacles(board: HTMLElement, spots: ReadonlyMap<number, Spot>): Obstacle[] {
  return Array.from(board.querySelectorAll<HTMLElement>(':scope > [data-testid="todo-sticky"]')).flatMap((card) => {
    const spot = spots.get(Number(card.dataset.stickyId));
    if (spot === undefined) return [];
    const bar = card.querySelector("header");
    const fallback = card.dataset.parentTask === undefined ? TOPIC_CLEARANCE : CHILD_CLEARANCE;
    return [{ spot, clearance: bar === null ? fallback : clearanceOfBar(bar.getBoundingClientRect().bottom, card.getBoundingClientRect().top) }];
  });
}

/** Góc trên trái của phần bảng đang thấy: theo chỗ cuộn ngang của vùng bảng và chỗ cuộn dọc của trang. */
export function visibleCorner(board: HTMLElement): Spot {
  const scroll = board.parentElement!;
  const box = board.getBoundingClientRect();
  const left = scroll.getBoundingClientRect().left + parseFloat(getComputedStyle(scroll).paddingLeft);
  return { x: onBoard(left - box.left), y: onBoard(-box.top) };
}
