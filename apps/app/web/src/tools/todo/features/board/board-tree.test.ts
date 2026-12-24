import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import { leastUsedColor, stickyNamed, withoutSticky, withoutTask } from "./board-logic.ts";
import { boardTree, branchOfSticky, branchOfTask, progressOf, topicsOf } from "./board-tree.ts";

const DONE_AT = "2026-01-02T00:00:00.000Z";
const task = (id: number, stickyId: number, doneAt: string | null = null): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: DONE_AT, doneAt, position: id });
const topic = (id: number, color: number, tasks: TaskDto[]): StickyDto => ({ id, name: `s${id}`, color, parent: null, position: id, doneCount: 0, tasks });
const child = (id: number, taskId: number, tasks: TaskDto[], doneCount = 0): StickyDto => ({ id, name: null, color: null, parent: { kind: "task", id: taskId }, position: id, doneCount, tasks });
const TODAY = { day: "2026-12-07", items: [], previous: null };
// s1: việc 1 → con 3 (việc 3 → cháu 4: việc 5; việc 4 đã xong); s2: việc 2.
const board: BoardDto = {
  today: TODAY,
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
