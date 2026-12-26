import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import { leastUsedColor, stickyNamed, withoutSticky, withoutTask } from "./board-logic.ts";
import { boardTree, branchOfSticky, branchOfTask, closedStickies, heldStickies, holdingBelow, nearestShownOrigin, newlyHidden, progressOf, topicsOf, visibleStickies } from "./board-tree.ts";

const DONE_AT = "2026-01-02T00:00:00.000Z";
const task = (id: number, stickyId: number, doneAt: string | null = null): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: DONE_AT, doneAt, position: id });
const topic = (id: number, color: number, tasks: TaskDto[]): StickyDto => ({ id, name: `s${id}`, color, parent: null, position: id, spot: null, doneCount: 0, tasks });
const child = (id: number, taskId: number, tasks: TaskDto[], doneCount = 0): StickyDto => ({ id, name: null, color: null, parent: { kind: "task", id: taskId }, position: id, spot: null, doneCount, tasks });
const PLAN = { day: "2026-12-08", items: [] };
const TODAY = { day: "2026-12-07", items: [], previous: null };
// s1: việc 1 → con 3 (việc 3 → cháu 4: việc 5; việc 4 đã xong); s2: việc 2.
const board: BoardDto = {
  layout: "grid", today: TODAY, plan: PLAN, signals: [],
  stickies: [topic(1, 2, [task(1, 1)]), topic(2, 3, [task(2, 2)]), child(3, 1, [task(3, 3), task(4, 3, DONE_AT)], 1), child(4, 3, [task(5, 4)])],
};
const ids = (b: { readonly stickies: ReadonlyArray<{ readonly id: number }> }) => b.stickies.map((s) => s.id);

describe("cây sticky (157 AC-4, AC-8)", () => {
  it("sticky con lấy tên việc gốc, màu sticky chủ đề, nhớ sticky chứa việc gốc; giữ thứ tự bảng", () => {
    const tree = boardTree({ ...board, stickies: [board.stickies[2]!, board.stickies[0]!, board.stickies[3]!] });
    expect(tree.stickies.map((s) => [s.id, s.name, s.color, s.from?.stickyName ?? null])).toEqual([
      [3, "t1", 2, "s1"],
      [1, "s1", 2, null],
      [4, "t3", 2, "t1"],
    ]);
    expect(tree.childOf.get(1)?.id).toBe(3);
    expect(tree.childOf.get(3)?.from).toEqual({ taskId: 3, clientKey: "k3", stickyId: 3, stickyName: "t1" });
  });

  it("sticky con mà việc gốc không còn thì không có trong cây", () => {
    expect(ids(boardTree({ stickies: [topic(1, 1, []), child(3, 1, [])] }))).toEqual([1]);
  });

  it("tiến độ chỉ đếm việc con trực tiếp; nhánh đếm mọi việc chưa xong bên dưới", () => {
    const tree = boardTree(board);
    expect(progressOf(tree.childOf.get(1)!)).toEqual({ done: 1, total: 2 });
    expect(branchOfTask(tree.childOf, 1)).toEqual({ stickyIds: new Set([3, 4]), taskIds: new Set([3, 4, 5]), open: 2 });
    expect(branchOfTask(tree.childOf, 2)).toEqual({ stickyIds: new Set(), taskIds: new Set(), open: 0 });
    expect(branchOfSticky(tree.childOf, tree.stickies[0]!)).toEqual({ stickyIds: new Set([1, 3, 4]), taskIds: new Set([1, 3, 4, 5]), open: 2 });
    expect(branchOfSticky(tree.childOf, tree.childOf.get(1)!).open).toBe(1);
  });

  it("gỡ việc hay sticky thì gỡ luôn nhánh (AC-10)", () => {
    expect(ids(withoutTask(board, 1))).toEqual([1, 2]);
    expect(ids(withoutTask(board, 3))).toEqual([1, 2, 3]);
    expect(ids(withoutSticky(board, 1))).toEqual([2]);
    expect(ids(withoutSticky(board, 3))).toEqual([1, 2]);
  });

  it("trùng tên, màu ít dùng chỉ xét sticky chủ đề (AC-14)", () => {
    expect(topicsOf(board.stickies).map((s) => s.id)).toEqual([1, 2]);
    expect(stickyNamed(board.stickies, "t1")).toBeUndefined();
    expect(leastUsedColor(topicsOf(board.stickies))).toBe(1);
  });
});

describe("sticky con đã đóng thì ẩn (158 AC-1, 3, 6)", () => {
  // s1: việc 1 (A) → con 3: việc 3 (B) → con 4: việc 5 (C); s2: việc 2.
  const three = (a: boolean, b: boolean, c: boolean): BoardDto => ({
    layout: "grid", today: TODAY, plan: PLAN, signals: [],
    stickies: [
      topic(1, 2, [task(1, 1, a ? DONE_AT : null)]),
      topic(2, 3, [task(2, 2)]),
      child(3, 1, [task(3, 3, b ? DONE_AT : null)], b ? 1 : 0),
      child(4, 3, [task(5, 4, c ? DONE_AT : null)], c ? 1 : 0),
    ],
  });
  const shown = (b: BoardDto, held: number[] = []) => visibleStickies(boardTree(b), new Set(held)).map((s) => s.id);

  it("ẩn khi việc gốc đã xong và không còn việc chưa xong; chỉ việc con xong hết thì chưa ẩn", () => {
    expect(shown(three(false, false, true))).toEqual([1, 2, 3, 4]);
    expect(shown(three(false, true, true))).toEqual([1, 2, 3]);
    expect(shown(three(true, true, true))).toEqual([1, 2]);
    expect(closedStickies(boardTree(three(true, true, true)))).toEqual(new Set([3, 4]));
  });

  it("còn việc chưa xong trong cache thì không ẩn dù việc gốc đang ghi đã xong", () => {
    expect(shown(three(false, true, false))).toEqual([1, 2, 3, 4]);
  });

  it("sticky con trống của việc gốc đã xong cũng ẩn", () => {
    expect(shown({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [topic(1, 1, [task(1, 1, DONE_AT)]), child(3, 1, [])] })).toEqual([1]);
  });

  it("đang giữ thì không ẩn, kéo theo mọi sticky phía trên; không giữ sticky phía dưới", () => {
    expect(shown(three(true, true, true), [4])).toEqual([1, 2, 3, 4]);
    expect(shown(three(true, true, true), [3])).toEqual([1, 2, 3]);
  });

  it("giữ: thẻ báo, dòng đang chờ ghi, lần tick đang gửi", () => {
    const tree = boardTree(three(true, true, true));
    expect(heldStickies(tree, { kept: new Set([9]), pending: [], ticking: new Map(), shown: new Set() })).toEqual(new Set([9]));
    expect(heldStickies(tree, { kept: new Set(), pending: [{ stickyId: 4 }], ticking: new Map(), shown: new Set() })).toEqual(new Set([4]));
    expect(heldStickies(tree, { kept: new Set(), pending: [], ticking: new Map([[3, false]]), shown: new Set([3]) })).toEqual(new Set([3]));
  });

  // "Sticky chỉ ẩn, hiện khi server đã lưu": lần tick đang gửi không làm sticky đang ẩn hiện lại trước.
  it("lần tick đang gửi chỉ giữ sticky đang hiện", () => {
    const tree = boardTree(three(true, true, true));
    expect(heldStickies(tree, { kept: new Set(), pending: [], ticking: new Map([[3, false]]), shown: new Set([1, 2]) })).toEqual(new Set());
  });

  it("sticky có thứ đang giữ ở bên dưới: mọi tầng phía trên, không gồm chính nó", () => {
    const tree = boardTree(three(true, true, true));
    expect(holdingBelow(tree, new Set([4]))).toEqual(new Set([3, 1]));
    expect(holdingBelow(tree, new Set([1]))).toEqual(new Set());
  });
});

describe("sticky vừa ẩn (158 AC-9)", () => {
  const tree = { stickies: [1, 2, 3].map((id) => ({ id })) };

  it("lần trước có trong lưới, lần này không mà vẫn còn trong cây", () => {
    expect(newlyHidden([1, 2, 3], [1, 3], tree)).toEqual([2]);
    expect(newlyHidden([1, 2, 4], [1, 2], tree)).toEqual([]);
    expect(newlyHidden([], [1], tree)).toEqual([]);
  });
});

describe("việc gốc gần nhất còn hiện (158 AC-2)", () => {
  const tree = boardTree(board);
  const from = tree.childOf.get(3)!.from!;

  it("sticky chứa việc gốc còn hiện thì là nó", () => {
    expect(nearestShownOrigin(from, tree, [1, 2, 3])).toEqual(from);
  });

  it("nhiều tầng ẩn cùng lúc thì leo tới dòng còn thấy", () => {
    expect(nearestShownOrigin(from, tree, [1, 2])).toEqual(tree.childOf.get(1)!.from);
  });
});
