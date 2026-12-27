import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto, TaskDto } from "./api.ts";
import { childFailed, closedHolder, finishFailed, reopenedRoots, showOutcome, staleTickErrors, toldElsewhere, topmostHidden } from "./board-changes.ts";
import { boardTree, doneTaskIds } from "./board-tree.ts";
import type { TickOrigin } from "./tick-sender.ts";

const DONE_AT = "2026-01-02T00:00:00.000Z";
const task = (id: number, stickyId: number, done: boolean): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: DONE_AT, doneAt: done ? DONE_AT : null, position: id });
const topic = (tasks: TaskDto[]): StickyDto => ({ id: 1, name: "s1", color: 1, parent: null, position: 1, spot: null, doneCount: 0, tasks });
const child = (id: number, taskId: number, tasks: TaskDto[]): StickyDto => ({ id, name: null, color: null, parent: { kind: "task", id: taskId }, position: id, spot: null, doneCount: 0, tasks });
/** Ba tầng: việc 1 (A) → sticky 3 (việc 3 = B) → sticky 4 (việc 5 = C). */
const board = (a: boolean, b: boolean, c: boolean, extra: TaskDto[] = []): BoardDto => ({
  layout: "grid", today: { day: "2026-12-07", items: [], previous: null }, plan: { day: "2026-12-08", items: [] }, signals: [],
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
  const error = (taskId: number, done: boolean) => ({ taskId, title: "x", done, origin: "toggle" as const });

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
const errorsFrom = (origin: TickOrigin, ...ids: number[]) => new Map(ids.map((taskId) => [taskId, { taskId, title: "x", done: true, origin }]));
const errorsOf = (...ids: number[]) => errorsFrom("toggle", ...ids);

describe("lỗi tick việc gốc hiện ở nơi phát lệnh (158 AC-9)", () => {
  const places = (origin: TickOrigin, notice: typeof childNotice | null, footer: readonly number[]) => ({
    footer: finishFailed(errorsFrom(origin, 1), 1),
    dock: childFailed(notice, errorsFrom(origin, 1)),
    silencedAtTask: toldElsewhere(notice, errorsFrom(origin, 1), new Set(footer)).has(1),
  });

  it("từ nút Xong việc gốc: cạnh nút, khay không ghi, sticky và dải im", () => {
    expect(places("finish", childNotice, [1])).toEqual({ footer: true, dock: false, silencedAtTask: true });
  });

  it("từ Hiện lại: ở khay, chân sticky con không ghi, sticky và dải im", () => {
    expect(places("show", childNotice, [])).toEqual({ footer: false, dock: true, silencedAtTask: true });
  });

  it("từ ô tick: chỉ ở sticky và dải, kể cả khi khay đang có câu Hiện lại", () => {
    expect(places("toggle", childNotice, [])).toEqual({ footer: false, dock: false, silencedAtTask: false });
  });

  it.each(["finish", "show"] as const)("nơi phát lệnh (%s) không còn hiện thì câu ở sticky hiện lại", (origin) => {
    expect(places(origin, null, []).silencedAtTask).toBe(false);
  });

  it("chỉ xét đúng việc: lỗi của việc khác không bị im theo", () => {
    expect(childFailed(childNotice, errorsFrom("show", 2))).toBe(false);
    expect(childFailed({ kind: "moved", text: "x" }, errorsFrom("show", 1))).toBe(false);
    expect(finishFailed(errorsFrom("finish", 2), 1)).toBe(false);
    expect(toldElsewhere(childNotice, errorsFrom("finish", 3), new Set([3, 4]))).toEqual(new Set([3]));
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
