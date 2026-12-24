import type { BoardDto, StickyDto } from "./api.ts";

/**
 * Cây việc của bảng (157, ADR-0063). Sticky con không mang tên, màu: tên là tên việc gốc, màu là màu sticky chủ đề ở gốc cây. Mọi chỗ vẽ lấy
 * từ đây. Thuần.
 */

/** Chỗ đứng của việc gốc, nhìn từ sticky con của nó. */
export interface StickyOrigin {
  readonly taskId: number;
  readonly clientKey: string;
  readonly stickyId: number;
  readonly stickyName: string;
}

/** Sticky như sẽ vẽ. */
export interface ShownSticky extends Omit<StickyDto, "name" | "color" | "parent"> {
  readonly name: string;
  readonly color: number;
  /** `null` = sticky chủ đề. */
  readonly from: StickyOrigin | null;
}

export interface BoardTree {
  /** Sticky còn trên bảng (đi được từ một sticky chủ đề), theo thứ tự của bảng. */
  readonly stickies: readonly ShownSticky[];
  /** Id việc gốc → sticky con của nó. */
  readonly childOf: ReadonlyMap<number, ShownSticky>;
}

export function boardTree(board: Pick<BoardDto, "stickies">): BoardTree {
  const waiting = new Map(board.stickies.flatMap((s) => (s.parent === null ? [] : [[s.parent.id, s] as const])));
  const childOf = new Map<number, ShownSticky>();
  const found = new Map<number, ShownSticky>();
  const queue = board.stickies.flatMap(({ parent, name, color, ...s }): ShownSticky[] => (parent === null ? [{ ...s, name: name ?? "", color: color ?? 1, from: null }] : []));
  // Hàng đợi dài thêm trong lúc duyệt: đi từ sticky chủ đề xuống.
  for (const sticky of queue) {
    found.set(sticky.id, sticky);
    for (const task of sticky.tasks) {
      const child = waiting.get(task.id);
      if (child === undefined) continue;
      waiting.delete(task.id);
      const { id, position, spot, doneCount, tasks } = child;
      const from = { taskId: task.id, clientKey: task.clientKey, stickyId: sticky.id, stickyName: sticky.name };
      const node = { id, position, spot, doneCount, tasks, name: task.title, color: sticky.color, from };
      childOf.set(task.id, node);
      queue.push(node);
    }
  }
  return { stickies: board.stickies.flatMap((s) => found.get(s.id) ?? []), childOf };
}

/** Bỏ các sticky con không còn đi tới được, sau khi gỡ một việc hay một sticky khỏi bảng. */
export function withoutBranches(board: BoardDto): BoardDto {
  const kept = new Set(boardTree(board).stickies.map((s) => s.id));
  return { ...board, stickies: board.stickies.filter((s) => kept.has(s.id)) };
}

export const topicsOf = (stickies: readonly StickyDto[]): StickyDto[] => stickies.filter((s) => s.parent === null);

export interface Progress {
  readonly done: number;
  readonly total: number;
}

/** Việc con trực tiếp, theo trạng thái server đã xác nhận (không tính lần tick đang gửi hay dòng chưa lưu). */
export function progressOf(child: Pick<StickyDto, "doneCount" | "tasks">): Progress {
  return { done: child.doneCount, total: child.doneCount + child.tasks.filter((t) => t.doneAt === null).length };
}

export const openOf = (progress: Progress | null): number => (progress === null ? 0 : progress.total - progress.done);

/** Mọi thứ bên dưới một việc. */
export interface Branch {
  readonly stickyIds: ReadonlySet<number>;
  readonly taskIds: ReadonlySet<number>;
  /** Số việc chưa xong đã lưu trong nhánh. */
  readonly open: number;
}

/** Nhánh đi từ các sticky con `first` xuống. */
function branchFrom(childOf: BoardTree["childOf"], first: ReadonlyArray<ShownSticky | undefined>): Branch {
  const stickyIds = new Set<number>();
  const taskIds = new Set<number>();
  let open = 0;
  const queue = first.filter((s) => s !== undefined);
  for (const sticky of queue) {
    stickyIds.add(sticky.id);
    open += openOf(progressOf(sticky));
    for (const task of sticky.tasks) {
      taskIds.add(task.id);
      const child = childOf.get(task.id);
      if (child !== undefined) queue.push(child);
    }
  }
  return { stickyIds, taskIds, open };
}

export const branchOfTask = (childOf: BoardTree["childOf"], taskId: number): Branch => branchFrom(childOf, [childOf.get(taskId)]);

/** Mọi thứ đi cùng khi xoá một sticky: chính nó, việc của nó và các nhánh. `open` chỉ đếm việc bên dưới, không đếm việc của chính nó. */
export function branchOfSticky(childOf: BoardTree["childOf"], sticky: Pick<ShownSticky, "id" | "tasks">): Branch {
  const below = branchFrom(childOf, sticky.tasks.map((t) => childOf.get(t.id)));
  return { stickyIds: new Set([sticky.id, ...below.stickyIds]), taskIds: new Set([...sticky.tasks.map((t) => t.id), ...below.taskIds]), open: below.open };
}

/** Id mọi việc đã xong, theo bảng đang có (không theo lần tick đang gửi). */
export const doneTaskIds = (tree: Pick<BoardTree, "stickies">): ReadonlySet<number> =>
  new Set(tree.stickies.flatMap((s) => s.tasks.flatMap((t) => (t.doneAt === null ? [] : [t.id]))));

/** Sticky con đã đóng (158): việc gốc đã xong và không còn việc chưa xong, theo bảng đang có (không theo lần tick đang gửi). */
export function closedStickies(tree: Pick<BoardTree, "stickies">): ReadonlySet<number> {
  const done = doneTaskIds(tree);
  return new Set(tree.stickies.flatMap((s) => (s.from !== null && done.has(s.from.taskId) && s.tasks.every((t) => t.doneAt !== null) ? [s.id] : [])));
}

/**
 * Sticky đang giữ thứ chưa lưu: thẻ tự báo (`kept`), còn dòng chờ ghi nhanh, hay còn lần tick đang gửi. Lần tick chỉ giữ sticky đang hiện
 * (`shown`, của lần vẽ trước): sticky đã ẩn chỉ hiện lại khi server đã lưu.
 */
export function heldStickies(
  tree: Pick<BoardTree, "stickies">,
  holds: {
    readonly kept: ReadonlySet<number>;
    readonly pending: ReadonlyArray<{ readonly stickyId: number }>;
    readonly ticking: ReadonlyMap<number, boolean>;
    readonly shown: ReadonlySet<number>;
  },
): ReadonlySet<number> {
  const ticking = tree.stickies.flatMap((s) => (holds.shown.has(s.id) && s.tasks.some((t) => holds.ticking.has(t.id)) ? [s.id] : []));
  return new Set([...holds.kept, ...holds.pending.map((p) => p.stickyId), ...ticking]);
}

/** Mọi sticky phía trên một sticky đang giữ: giữ một sticky thì giữ cả các sticky phía trên (158). */
export function holdingBelow(tree: Pick<BoardTree, "stickies">, held: ReadonlySet<number>): ReadonlySet<number> {
  const byId = new Map(tree.stickies.map((s) => [s.id, s]));
  const above = new Set<number>();
  for (const id of held) {
    for (let from = byId.get(id)?.from; from !== undefined && from !== null && !above.has(from.stickyId); from = byId.get(from.stickyId)?.from) above.add(from.stickyId);
  }
  return above;
}

/**
 * Danh sách đang hiện (158): bỏ sticky con đã đóng, trừ cái đang giữ và mọi sticky phía trên nó. Dùng cho lưới, đích chuyển, thứ tự và miễn gập;
 * tiến độ, nhãn Hôm nay, câu đếm khi xoá vẫn đọc cây đầy đủ.
 */
export function visibleStickies(tree: Pick<BoardTree, "stickies">, held: ReadonlySet<number>): readonly ShownSticky[] {
  const closed = closedStickies(tree);
  const above = holdingBelow(tree, held);
  return tree.stickies.filter((s) => !closed.has(s.id) || held.has(s.id) || above.has(s.id));
}

/** Sticky vừa ẩn (158): lần trước có trong lưới (`before`), lần này không, mà vẫn còn trong cây (không phải bị xoá). */
export function newlyHidden(before: readonly number[], visible: readonly number[], tree: { readonly stickies: ReadonlyArray<{ readonly id: number }> }): number[] {
  const shown = new Set(visible);
  const kept = new Set(tree.stickies.map((s) => s.id));
  return before.filter((id) => !shown.has(id) && kept.has(id));
}

/** Việc gốc gần nhất còn thấy, tính từ `from` lên: nhiều tầng ẩn cùng lúc thì sticky chứa `from` cũng không còn (158). */
export function nearestShownOrigin(from: StickyOrigin, tree: Pick<BoardTree, "stickies">, visible: readonly number[]): StickyOrigin {
  const byId = new Map(tree.stickies.map((s) => [s.id, s]));
  let origin = from;
  while (!visible.includes(origin.stickyId)) {
    const above = byId.get(origin.stickyId)?.from;
    if (above === undefined || above === null) break;
    origin = above;
  }
  return origin;
}
