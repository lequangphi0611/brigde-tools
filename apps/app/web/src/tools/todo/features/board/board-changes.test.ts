import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import { childFailed, closedHolder, reopenedRoots, showOutcome, staleTickErrors, toldElsewhere, topmostHidden } from "./board-changes.ts";
import { boardTree, doneTaskIds } from "./board-tree.ts";

const DONE_AT = "2026-01-02T00:00:00.000Z";
const task = (id: number, stickyId: number, done: boolean): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: DONE_AT, doneAt: done ? DONE_AT : null, position: id });
const topic = (tasks: TaskDto[]): StickyDto => ({ id: 1, name: "s1", color: 1, parent: null, position: 1, doneCount: 0, tasks });
const child = (id: number, taskId: number, tasks: TaskDto[]): StickyDto => ({ id, name: null, color: null, parent: { kind: "task", id: taskId }, position: id, doneCount: 0, tasks });
/** Ba tầng: việc 1 (A) → sticky 3 (việc 3 = B) → sticky 4 (việc 5 = C). */
const board = (a: boolean, b: boolean, c: boolean, extra: TaskDto[] = []): BoardDto => ({
  today: { day: "2026-12-07", items: [], previous: null },
  stickies: [topic([task(1, 1, a), ...extra]), child(3, 1, [task(3, 3, b)]), child(4, 3, [task(5, 4, c)])],
});
const tree = (a: boolean, b: boolean, c: boolean) => boardTree(board(a, b, c));
const before = (a: boolean, b: boolean, c: boolean) => doneTaskIds(tree(a, b, c));

describe("việc gốc tự mở lại (158 AC-7)", () => {
  it("đã xong về chưa xong mà sticky con có việc chưa xong: tên là việc gốc tầng thấp nhất, kèm số việc gốc khác", () => {
    expect(reopenedRoots(before(true, true, true), tree(false, false, false))).toEqual({ title: "t3", others: 1 });
    expect(reopenedRoots(before(true, false, false), tree(false, false, false))).toEqual({ title: "t1", others: 0 });
  });

  it("tự tay bỏ tick (việc con vẫn xong hết) thì không báo chính việc đó", () => {
    expect(reopenedRoots(before(true, false, false), tree(false, true, true))).toBeNull();
    // Bỏ tick B ở dải: server mở lại A; chỉ A được báo.
    expect(reopenedRoots(before(true, true, true), tree(false, false, true))).toEqual({ title: "t1", others: 0 });
  });

  it("việc thường mở lại, hay việc gốc vốn chưa xong, thì không báo", () => {
    expect(reopenedRoots(before(true, true, true), tree(true, true, false))).toBeNull();
    expect(reopenedRoots(before(false, false, false), tree(false, false, false))).toBeNull();
  });

  it("việc gốc có sticky con vừa hoàn tác: trạng thái xong đã theo dõi từ trước khi có sticky con", () => {
    const without: BoardDto = { ...board(true, true, true), stickies: [topic([task(1, 1, true)])] };
    expect(reopenedRoots(doneTaskIds(boardTree(without)), boardTree({ ...board(false, false, false), stickies: board(false, false, false).stickies.slice(0, 2) }))).toEqual({
      title: "t1",
      others: 0,
    });
  });
});

describe("sticky trên cùng trong các sticky vừa ẩn (158 AC-6)", () => {
  it("lấy tầng cao nhất, không theo thứ tự đưa vào", () => {
    expect(topmostHidden([4, 3], tree(true, true, true))?.id).toBe(3);
    expect(topmostHidden([4], tree(true, true, true))?.id).toBe(4);
    expect(topmostHidden([], tree(true, true, true))).toBeUndefined();
  });
});

describe("câu lỗi tick cũ của việc gốc (158 AC-9)", () => {
  const error = (taskId: number, done: boolean) => ({ taskId, title: "x", done });

  it("bảng đã đúng như lần tick muốn thì câu lỗi sai; chưa đúng thì giữ", () => {
    expect(staleTickErrors([error(1, true)], tree(true, true, true))).toEqual([1]);
    expect(staleTickErrors([error(1, false)], tree(false, true, true))).toEqual([1]);
    expect(staleTickErrors([error(1, true)], tree(false, true, true))).toEqual([]);
    expect(staleTickErrors([error(1, false)], tree(true, true, true))).toEqual([]);
  });

  it("chỉ xét việc gốc", () => {
    expect(staleTickErrors([error(5, false)], tree(false, false, false))).toEqual([]);
  });
});

describe("hoàn tác vào chỗ đang ẩn (158 AC-10)", () => {
  it("sticky đã đóng chứa thứ vừa lấy lại: việc thì sticky chứa nó, sticky con thì chính nó", () => {
    expect(closedHolder(tree(true, true, true), { kind: "task", id: 5 })?.id).toBe(4);
    expect(closedHolder(tree(true, true, true), { kind: "sticky", id: 3 })?.id).toBe(3);
  });

  it("còn hiện, ở sticky chủ đề, hay không còn trên bảng thì không có gì", () => {
    expect(closedHolder(tree(false, false, true), { kind: "task", id: 3 })).toBeNull();
    expect(closedHolder(tree(true, true, true), { kind: "task", id: 1 })).toBeNull();
    expect(closedHolder(tree(true, true, true), { kind: "sticky", id: 9 })).toBeNull();
  });
});

const childNotice = { kind: "child", text: "đã ẩn", root: { taskId: 1, stickyId: 1, title: "A" } } as const;
const errorsOf = (...ids: number[]) => new Map(ids.map((taskId) => [taskId, { taskId, title: "x", done: true }]));

describe("câu lỗi đã nói ở khay hay cạnh nút thì không lặp ở sticky (158 AC-9)", () => {
  it("câu Hiện lại đang ghi lỗi: đúng khi việc gốc của nó có lần tick lỗi", () => {
    expect(childFailed(childNotice, errorsOf(1))).toBe(true);
    expect(childFailed(childNotice, errorsOf(2))).toBe(false);
    expect(childFailed({ kind: "moved", text: "x" }, errorsOf(1))).toBe(false);
    expect(childFailed(null, errorsOf(1))).toBe(false);
  });

  it("gồm việc của khay đang ghi lỗi và việc có lỗi cạnh nút; khay đóng, nút mất thì không còn", () => {
    expect(toldElsewhere(childNotice, errorsOf(1, 3), new Set([3]))).toEqual(new Set([1, 3]));
    expect(toldElsewhere(null, errorsOf(1, 3), new Set())).toEqual(new Set());
    expect(toldElsewhere(childNotice, errorsOf(3), new Set())).toEqual(new Set());
  });
});

describe("chờ sticky con hiện lại sau Hiện lại (158 AC-4)", () => {
  const showing = { taskId: 1, stickyId: 3 };
  const at = (over: Partial<Parameters<typeof showOutcome>[1]>) =>
    showOutcome(showing, { visible: [1], intents: new Map([[1, false]]), errors: new Map(), childOf: new Map([[1, null]]), ...over });

  it("đang gửi, hay gửi xong mà bảng chưa đọc lại: chờ; thấy sticky: xong", () => {
    expect(at({})).toBe("wait");
    expect(at({ intents: new Map() })).toBe("wait");
    expect(at({ visible: [1, 3], intents: new Map() })).toBe("shown");
  });

  it("lỗi, việc không còn (404), hay bị tick lại thì thôi chờ", () => {
    expect(at({ intents: new Map(), errors: errorsOf(1) })).toBe("drop");
    expect(at({ childOf: new Map() })).toBe("drop");
    expect(at({ intents: new Map([[1, true]]) })).toBe("drop");
    // Đang gửi lại sau lần lỗi: còn chờ.
    expect(at({ errors: errorsOf(1) })).toBe("wait");
  });
});
