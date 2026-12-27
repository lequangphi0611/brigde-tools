import { placeTodayItem } from "./board-writes.ts";
import { todoCopy } from "./copy.ts";
import { orderMoves, type OrderMove } from "./today-logic.ts";

/** `null` = đang ở đầu (cuối). */
export interface TodayOrder {
  readonly top: (() => void) | null;
  readonly up: (() => void) | null;
  readonly down: (() => void) | null;
}

/** Ba nút sắp xếp của một mục ở dải Hôm nay (147) hay khu Ngày mai (194), theo `day` đang hiện; `null` = việc đã xong. */
export function todayOrderOf(day: string, openIds: readonly number[], { taskId, title }: { readonly taskId: number; readonly title: string }): TodayOrder | null {
  const moves = orderMoves(openIds, taskId);
  if (moves === null) return null;
  const step = (move: OrderMove | null): (() => void) | null =>
    move === null ? null : () => void placeTodayItem({ day, taskId, beforeId: move.beforeId }, todoCopy.position(title, move.rank, moves.count));
  return { top: step(moves.top), up: step(moves.up), down: step(moves.down) };
}
