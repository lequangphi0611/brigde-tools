import type { BoardDto, LayoutCommand, Spot } from "./api.ts";
import type { QueuedStep } from "./spot-sender.ts";

const same = (a: Spot | null, b: Spot): boolean => a !== null && a.x === b.x && a.y === b.y;

function withSpots(board: BoardDto, spots: ReadonlyMap<number, Spot>): BoardDto {
  return { ...board, stickies: board.stickies.map((s) => (spots.has(s.id) ? { ...s, spot: spots.get(s.id)! } : s)) };
}

export const withSpot = (board: BoardDto, stickyId: number, spot: Spot): BoardDto => withSpots(board, new Map([[stickyId, spot]]));

export function withLayout(board: BoardDto, command: LayoutCommand): BoardDto {
  const spots = command.layout === "free" ? (command.spots ?? []) : [];
  return { ...withSpots(board, new Map(spots.map(({ stickyId, x, y }) => [stickyId, { x, y }]))), layout: command.layout };
}

/** Bảng như sẽ thấy khi mọi lệnh đang chờ thành công: đọc lại giữa chừng không kéo sticky về chỗ cũ. */
export const withQueued = (board: BoardDto, steps: readonly QueuedStep[]): BoardDto =>
  steps.reduce(
    (current, step) => (step.kind === "layout" ? withLayout(current, step.command) : withSpots(current, new Map([...step.moves].map(([id, move]) => [id, move.spot])))),
    board,
  );

export const isSpotApplied = (board: BoardDto, stickyId: number, spot: Spot): boolean =>
  board.layout === "free" && board.stickies.some((s) => s.id === stickyId && same(s.spot, spot));

export function isLayoutApplied(board: BoardDto, command: LayoutCommand): boolean {
  if (board.layout !== command.layout) return false;
  const spots = command.layout === "free" ? (command.spots ?? []) : [];
  return spots.every((spot) => {
    const sticky = board.stickies.find((s) => s.id === spot.stickyId);
    return sticky === undefined || same(sticky.spot, spot);
  });
}
