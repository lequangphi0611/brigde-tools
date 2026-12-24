import { closedStickies, doneTaskIds, type BoardTree, type ShownSticky } from "./board-tree.ts";
import type { DockMessage } from "./dock-store.ts";
import type { TickError, TickOrigin, TickState } from "./tick-sender.ts";

/** Đọc ra từ hai lần bảng đổi (158). Thuần. */

/** Số tầng phía trên một sticky. */
function depthOf(byId: ReadonlyMap<number, ShownSticky>, sticky: ShownSticky): number {
  let depth = 0;
  for (let from = sticky.from; from !== null; from = byId.get(from.stickyId)?.from ?? null) depth++;
  return depth;
}

/** Nhiều sticky ẩn cùng lúc thì báo cái trên cùng. */
export function topmostHidden(hidden: readonly number[], tree: Pick<BoardTree, "stickies">): ShownSticky | undefined {
  const byId = new Map(tree.stickies.map((s) => [s.id, s]));
  return hidden.flatMap((id) => byId.get(id) ?? []).sort((a, b) => depthOf(byId, a) - depthOf(byId, b))[0];
}

/**
 * Việc gốc tự mở lại: từ đã xong về chưa xong và sticky con của nó có việc chưa xong (tự tay bỏ tick thì sticky con không có việc chưa xong).
 * `doneBefore`: mọi việc đã xong ở lần đọc trước, kể cả việc lúc đó chưa có sticky con. `title` là việc gốc ở tầng thấp nhất.
 */
export function reopenedRoots(doneBefore: ReadonlySet<number>, tree: BoardTree): { readonly title: string; readonly others: number } | null {
  const done = doneTaskIds(tree);
  const byId = new Map(tree.stickies.map((s) => [s.id, s]));
  const children = [...tree.childOf]
    .flatMap(([taskId, child]) => (doneBefore.has(taskId) && !done.has(taskId) && child.tasks.some((t) => t.doneAt === null) ? [child] : []))
    .sort((a, b) => depthOf(byId, b) - depthOf(byId, a));
  const lowest = children[0];
  return lowest === undefined ? null : { title: lowest.name, others: children.length - 1 };
}

/** Việc gốc mà câu "Hãy tick lại" nay đã sai: bảng đã đúng như lần tick đó muốn (mất câu trả lời mà server đã lưu, hay đổi ở nơi khác). */
export function staleTickErrors(errors: Iterable<TickError>, tree: BoardTree): number[] {
  const done = doneTaskIds(tree);
  return [...errors].filter((e) => tree.childOf.has(e.taskId) && done.has(e.taskId) === e.done).map((e) => e.taskId);
}

/** Sticky con đã đóng đang chứa thứ vừa lấy lại (việc), hay chính là nó (sticky); `null` = thứ đó không nằm ở chỗ ẩn. */
export function closedHolder(tree: Pick<BoardTree, "stickies">, item: { readonly kind: "task" | "sticky"; readonly id: number }): ShownSticky | null {
  const holder = tree.stickies.find((s) => (item.kind === "sticky" ? s.id === item.id : s.tasks.some((t) => t.id === item.id)));
  return holder !== undefined && closedStickies(tree).has(holder.id) ? holder : null;
}

const hasError = (errors: TickState["errors"], taskId: number, origin?: TickOrigin): boolean =>
  [...errors.values()].some((e) => e.taskId === taskId && (origin === undefined || e.origin === origin));

/** Lỗi của nút "Xong việc gốc": chỉ lần tick phát từ nút đó, để ghi cạnh nút. */
export const finishFailed = (errors: TickState["errors"], taskId: number): boolean => hasError(errors, taskId, "finish");

/** Câu ở khay đang ghi lỗi: lần "Hiện lại" việc gốc của nó không thành. */
export const childFailed = (notice: DockMessage | null, errors: TickState["errors"]): boolean => notice?.kind === "child" && hasError(errors, notice.root.taskId, "show");

/**
 * Việc mà lỗi đang hiện đúng nơi phát lệnh, cạnh nút (`footer`) hay ở khay: sticky và dải Hôm nay không nói thêm "Hãy tick lại". Nơi đó mất thì
 * không còn trong tập này, câu ở việc hiện lại.
 */
export function toldElsewhere(notice: DockMessage | null, errors: TickState["errors"], footer: ReadonlySet<number>): ReadonlySet<number> {
  const told = new Set([...footer].filter((taskId) => finishFailed(errors, taskId)));
  if (notice?.kind === "child" && childFailed(notice, errors)) told.add(notice.root.taskId);
  return told;
}

/**
 * Đang chờ sticky con hiện lại sau "Hiện lại": `shown` = đã thấy, đưa con trỏ tới; `drop` = lần này không thành (lỗi, việc không còn, bị tick
 * lại), thôi chờ để sau này không kéo con trỏ.
 */
export function showOutcome(
  showing: { readonly taskId: number; readonly stickyId: number },
  state: {
    readonly visible: readonly number[];
    readonly intents: TickState["intents"];
    readonly errors: TickState["errors"];
    readonly childOf: ReadonlyMap<number, unknown>;
  },
): "shown" | "drop" | "wait" {
  const { taskId, stickyId } = showing;
  if (state.visible.includes(stickyId)) return "shown";
  const intent = state.intents.get(taskId);
  if (intent === true || !state.childOf.has(taskId)) return "drop";
  return intent === undefined && hasError(state.errors, taskId) ? "drop" : "wait";
}
