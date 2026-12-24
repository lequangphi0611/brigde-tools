/**
 * Kiểu bảng và toạ độ (159, ADR-0064). Toạ độ là góc trên trái của sticky trên bảng tự do, px, tính từ góc trên trái của bảng;
 * khác `position` (thứ tự trong lưới). Công thức chọn chỗ viết lại ở web; `scripts/todo/spot-rules.test.ts` so hai bản.
 */
export type BoardLayout = "grid" | "free";

export interface Spot {
  readonly x: number;
  readonly y: number;
}

export const MAX_SPOT = 20_000;
export const STICKY_WIDTH = 280;
export const STICKY_GAP = 16;
/** Sticky con thấp hơn sticky chứa việc gốc chừng này. */
export const CHILD_DROP = 48;
/** Phần phải chừa để thấy trọn dải tên, khi server không đo được. */
export const TOPIC_CLEARANCE = 67;
export const CHILD_CLEARANCE = 90;
/** Mép phải tối thiểu server giả định: hai cột. */
export const MIN_BOARD_RIGHT = 2 * STICKY_WIDTH + STICKY_GAP;

const inRange = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= MAX_SPOT;
export const isSpot = (spot: Spot): boolean => inRange(spot.x) && inRange(spot.y);

export const boardRight = (spots: readonly Spot[]): number => spots.reduce((right, s) => Math.max(right, s.x + STICKY_WIDTH), MIN_BOARD_RIGHT);

/** Điểm bắt đầu của sticky con: bên phải sticky chứa việc gốc, hết chỗ thì bên trái, không nữa thì sát mép phải. */
export function childStart(parent: Spot, right: number): Spot {
  const after = parent.x + STICKY_WIDTH + STICKY_GAP;
  const before = parent.x - STICKY_WIDTH - STICKY_GAP;
  const x = after + STICKY_WIDTH <= right ? after : before >= 0 ? before : Math.max(0, right - STICKY_WIDTH);
  return { x, y: Math.min(MAX_SPOT, parent.y + CHILD_DROP) };
}

export interface Obstacle {
  readonly spot: Spot;
  /** Phần phải chừa trống tính từ mép trên để thấy trọn dải tên. */
  readonly clearance: number;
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

interface SpotNode {
  readonly id: number;
  readonly parent: { readonly id: number } | null;
  readonly spot: Spot | null;
}

/**
 * Chỗ cho mọi sticky còn thiếu toạ độ trong số `stickies` còn trên bảng: sticky chứa việc gốc trước, sticky con sau (cùng tầng giữ
 * thứ tự đầu vào). `stickyOfTask`: việc còn trên bảng → sticky chứa nó. Sticky chưa có chỗ không tính là vướng.
 */
export function spotsForMissing(stickies: readonly SpotNode[], stickyOfTask: ReadonlyMap<number, number>): Array<{ stickyId: number; spot: Spot }> {
  const byId = new Map(stickies.map((s) => [s.id, s]));
  const parentOf = (s: SpotNode): number | undefined => (s.parent === null ? undefined : stickyOfTask.get(s.parent.id));
  const depthOf = (sticky: SpotNode): number => {
    let depth = 0;
    for (let s: SpotNode | undefined = sticky; s && s.parent !== null; s = byId.get(parentOf(s) ?? 0)) depth++;
    return depth;
  };
  const missing = stickies.filter((s) => s.spot === null).map((sticky) => ({ sticky, depth: depthOf(sticky) })).sort((a, b) => a.depth - b.depth);
  if (missing.length === 0) return [];

  const placed = new Map<number, Obstacle>();
  const clearanceOf = (s: SpotNode): number => (s.parent === null ? TOPIC_CLEARANCE : CHILD_CLEARANCE);
  for (const s of stickies) if (s.spot !== null) placed.set(s.id, { spot: s.spot, clearance: clearanceOf(s) });

  return missing.map(({ sticky }) => {
    const parent = placed.get(parentOf(sticky) ?? 0);
    const others = [...placed.values()];
    const start = parent ? childStart(parent.spot, boardRight(others.map((o) => o.spot))) : { x: 0, y: 0 };
    const spot = clearSpot(start, clearanceOf(sticky), others);
    placed.set(sticky.id, { spot, clearance: clearanceOf(sticky) });
    return { stickyId: sticky.id, spot };
  });
}
