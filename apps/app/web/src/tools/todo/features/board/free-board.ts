/**
 * Phần tính được của bảng tự do (159, ADR-0064). Công thức chọn chỗ viết lại của `spot.ts` ở server (web không import server): đổi một nơi thì
 * đổi cả hai, `scripts/todo/spot-rules.test.ts` so hai bản.
 */
import type { BoardLayout, Spot } from "./api.ts";

export const MAX_SPOT = 20_000;
export const STICKY_WIDTH = 280;
export const STICKY_GAP = 16;
/** Sticky con thấp hơn sticky chứa việc gốc chừng này. */
export const CHILD_DROP = 48;
/** Dải tên dù thấp cũng chừa chừng này. */
const MIN_CLEARANCE = 48;
/** Phần phải chừa để thấy trọn dải tên, khi không đo (chỗ sắp đặt, hay thẻ chưa đo được). */
export const TOPIC_CLEARANCE = 67;
export const CHILD_CLEARANCE = 90;
/** Dưới bề ngang này bảng luôn là lưới co giãn, không kéo (mốc của `PageLayout`). */
export const NARROW_QUERY = "(max-width: 899px)";

export interface Obstacle {
  readonly spot: Spot;
  /** Phần phải chừa trống tính từ mép trên để thấy trọn dải tên. */
  readonly clearance: number;
}

/** Phần phải chừa của một sticky đang hiện: đáy dải tên đo được tính từ mép trên thẻ, thêm 2px vành. */
export const clearanceOfBar = (barBottom: number, cardTop: number): number => Math.max(MIN_CLEARANCE, Math.ceil(barBottom - cardTop + 2));

/** Điểm bắt đầu của sticky con: bên phải sticky chứa việc gốc, hết chỗ thì bên trái, không nữa thì sát mép phải (`right`). */
export function childStart(parent: Spot, right: number): Spot {
  const after = parent.x + STICKY_WIDTH + STICKY_GAP;
  const before = parent.x - STICKY_WIDTH - STICKY_GAP;
  const x = after + STICKY_WIDTH <= right ? after : before >= 0 ? before : Math.max(0, right - STICKY_WIDTH);
  return { x: Math.round(x), y: Math.min(MAX_SPOT, parent.y + CHILD_DROP) };
}

/** Đi xuống từ `start` tới khi không che dải tên của sticky nào và không bị chúng che dải tên. */
export function clearSpot(start: Spot, clearance: number, others: readonly Obstacle[]): Spot {
  const x = Math.min(MAX_SPOT, start.x);
  let y = Math.min(MAX_SPOT, start.y);
  for (;;) {
    let next = y;
    for (const { spot, clearance: own } of others) {
      if (Math.abs(spot.x - x) >= STICKY_WIDTH) continue;
      if ((spot.y <= y && y < spot.y + own) || (y < spot.y && spot.y < y + clearance)) next = Math.max(next, spot.y + own);
    }
    next = Math.min(MAX_SPOT, next);
    if (next <= y) return { x, y };
    y = next;
  }
}

export interface DrawnSticky {
  readonly id: number;
  readonly spot: Spot | null;
  readonly child: boolean;
}

/** Chỗ vẽ của từng sticky. Thiếu toạ độ (server chưa kịp cấp) thì chọn từ góc (0, 0), tránh dải tên của sticky đã có chỗ. */
export function drawnSpots(stickies: readonly DrawnSticky[]): ReadonlyMap<number, Spot> {
  const clearanceOf = (s: DrawnSticky): number => (s.child ? CHILD_CLEARANCE : TOPIC_CLEARANCE);
  const spots = new Map<number, Spot>();
  const taken: Obstacle[] = [];
  const put = (sticky: DrawnSticky, spot: Spot): void => {
    spots.set(sticky.id, spot);
    taken.push({ spot, clearance: clearanceOf(sticky) });
  };
  for (const sticky of stickies) if (sticky.spot !== null) put(sticky, sticky.spot);
  for (const sticky of stickies) if (sticky.spot === null) put(sticky, clearSpot({ x: 0, y: 0 }, clearanceOf(sticky), taken));
  return spots;
}

export const boardRight = (visibleWidth: number, spots: Iterable<Spot>): number => [...spots].reduce((right, s) => Math.max(right, s.x + STICKY_WIDTH), visibleWidth);

/** Id → `z-index`: sticky đặt thấp hơn nằm trên; sticky vừa chạm trên cùng; sticky đang kéo trên nữa. */
export function stackOrder(items: ReadonlyArray<{ readonly id: number; readonly y: number }>, touched: number | null, dragged: number | null): ReadonlyMap<number, number> {
  const rank = (id: number): number => (id === dragged ? 2 : id === touched ? 1 : 0);
  const sorted = [...items].sort((a, b) => rank(a.id) - rank(b.id) || a.y - b.y);
  return new Map(sorted.map((item, index) => [item.id, index + 1]));
}

/** `first`: chưa xếp lần nào; `saved`: đang lưới, có chỗ đã xếp; `tidy`: đang tự do. */
export type LayoutAction = "first" | "saved" | "tidy";

export function layoutAction(layout: BoardLayout, spots: ReadonlyArray<Spot | null>): LayoutAction {
  if (layout === "free") return "tidy";
  return spots.some((spot) => spot !== null) ? "saved" : "first";
}

/** Di chưa tới chừng này (px) thì là bấm, không phải kéo. */
const DRAG_THRESHOLD = 4;

export const passedThreshold = (dx: number, dy: number): boolean => Math.hypot(dx, dy) >= DRAG_THRESHOLD;

const clamp = (n: number, max: number): number => Math.round(Math.min(Math.max(0, n), Math.floor(Math.min(max, MAX_SPOT))));

/** Chỗ thả được: không qua mép trái, mép trên, mép phải (`maxX`) của bảng. */
export const clampSpot = (spot: Spot, maxX: number): Spot => ({ x: clamp(spot.x, maxX), y: clamp(spot.y, MAX_SPOT) });

/** Mỗi lần bấm nút dời đi chừng này (px). */
const MOVE_STEP = 32;

export type MoveWay = "left" | "right" | "up" | "down";

/** Chỗ tới của từng nút dời; `null` = đang ở mép đó. */
export function moveTargets(spot: Spot, maxX: number): Readonly<Record<MoveWay, Spot | null>> {
  const to = (dx: number, dy: number): Spot | null => {
    const next = clampSpot({ x: spot.x + dx, y: spot.y + dy }, maxX);
    return next.x === spot.x && next.y === spot.y ? null : next;
  };
  return { left: to(-MOVE_STEP, 0), right: to(MOVE_STEP, 0), up: to(0, -MOVE_STEP), down: to(0, MOVE_STEP) };
}
