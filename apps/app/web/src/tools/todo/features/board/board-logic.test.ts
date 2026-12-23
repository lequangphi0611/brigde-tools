import { describe, expect, it } from "vitest";
import type { StickyDto, TaskDto } from "./api.ts";
import { checkStickyName, checkTaskTitle, doneSection, focusAfterDelete, leastUsedColor, orphanTasks, stickyView, withNewTask, withoutTask, withSticky, withTask } from "./board-logic.ts";
import type { PendingTask } from "./quick-add-queue.ts";

const task = (id: number, doneAt: string | null = null, position = id, stickyId = 1): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: "2026-01-01T00:00:00.000Z", doneAt, position });
const DONE_AT = "2026-01-02T00:00:00.000Z";
const sticky: StickyDto = { id: 1, name: "s", color: 1, position: 1, doneCount: 1, tasks: [task(1), task(2), task(3, DONE_AT)] };
const other: StickyDto = { id: 2, name: "b", color: 2, position: 2, doneCount: 0, tasks: [] };
const pending = (clientKey: string, status: PendingTask["status"]): PendingTask => ({ clientKey, stickyId: 1, title: clientKey, status, reason: status === "unsaved" ? "server" : null });
const titles = (rows: ReadonlyArray<{ readonly title: string }>) => rows.map((r) => r.title);

describe("kiểm chữ (145 AC-8, AC-10)", () => {
  it("cắt khoảng trắng, đếm theo ký tự Unicode", () => {
    expect(checkTaskTitle("   ")).toEqual({ kind: "empty" });
    expect(checkTaskTitle("  Họp 1-1  ")).toEqual({ kind: "ok", text: "Họp 1-1" });
    expect(checkTaskTitle("😀".repeat(200)).kind).toBe("ok");
    expect(checkTaskTitle("a".repeat(201))).toEqual({ kind: "too_long", length: 201 });
    expect(checkStickyName("a".repeat(41))).toEqual({ kind: "too_long", length: 41 });
  });
});

describe("leastUsedColor (145 AC-9)", () => {
  it("màu ít dùng nhất, bằng nhau lấy số nhỏ", () => {
    expect(leastUsedColor([])).toBe(1);
    expect(leastUsedColor([1, 2, 3, 5, 6].map((color) => ({ color })))).toBe(4);
  });
});

describe("stickyView", () => {
  it("dòng chờ đứng sau việc chưa xong đã lưu; đếm cả đang lưu và chưa lưu; không hiện đôi", () => {
    const view = stickyView(sticky, [pending("x", "unsaved"), pending("k2", "sending"), pending("y", "queued")], new Map());
    expect(titles(view.open)).toEqual(["t1", "t2", "x", "y"]);
    expect(view.open.map((r) => r.state)).toEqual(["open", "open", "unsaved", "saving"]);
    expect(view.openCount).toBe(4);
    expect(view.unsavedCount).toBe(1);
  });

  it("ý định tick hiện ngay: vừa xong đứng đầu Đã xong, bỏ tick về đúng chỗ cũ (AC-11)", () => {
    expect(titles(stickyView(sticky, [], new Map([[1, true]])).done)).toEqual(["t1", "t3"]);
    expect(titles(stickyView(sticky, [], new Map([[3, false]])).open)).toEqual(["t1", "t2", "t3"]);
  });
});

describe("vá cache", () => {
  it("thêm sticky và việc không sinh bản đôi, đúng thứ tự", () => {
    const board = withSticky({ stickies: [sticky] }, other);
    expect(board.stickies.map((s) => s.id)).toEqual([1, 2]);
    expect(withSticky(board, sticky).stickies).toHaveLength(2);
    const added = withNewTask(withNewTask(board, task(4)), task(4));
    expect(added.stickies[0]!.tasks.map((t) => t.id)).toEqual([1, 2, 4, 3]);
  });

  it("sticky và việc chưa xong xếp theo vị trí, bằng nhau thì id (146 AC-1)", () => {
    const board = withSticky({ stickies: [{ ...other, position: 1 }] }, { ...sticky, position: 5 });
    expect(board.stickies.map((s) => s.id)).toEqual([2, 1]);
    const moved: StickyDto = { ...sticky, tasks: [task(1, null, 9), task(2, null, 3), task(4, null, 3)] };
    expect(titles(stickyView(moved, [], new Map()).open)).toEqual(["t2", "t4", "t1"]);
  });

  it("câu trả lời tạo việc về muộn không bỏ tick của việc đã có trên bảng", () => {
    const board = withNewTask({ stickies: [sticky] }, task(3));
    expect(board.stickies[0]!.tasks.find((t) => t.id === 3)?.doneAt).toBe(DONE_AT);
  });

  it("việc lưu xong đặt theo stickyId của server; đã có ở sticky khác thì giữ nguyên chỗ", () => {
    const board = { stickies: [sticky, other] };
    expect(withNewTask(board, task(4, null, 4, 2)).stickies[1]!.tasks.map((t) => t.id)).toEqual([4]);
    expect(withNewTask(board, task(1, null, 1, 2))).toEqual(board);
  });

  it("tick và xoá đổi số việc đã xong theo chênh lệch, không đếm hai lần (146 AC-11)", () => {
    const board = { stickies: [sticky] };
    const ticked = withTask(board, task(1, DONE_AT));
    expect(ticked.stickies[0]!.doneCount).toBe(2);
    expect(withTask(ticked, task(1, DONE_AT)).stickies[0]!.doneCount).toBe(2);
    expect(withTask(ticked, task(1)).stickies[0]!.doneCount).toBe(1);
    expect(withoutTask(board, 3).stickies[0]).toMatchObject({ doneCount: 0, tasks: [{ id: 1 }, { id: 2 }] });
    expect(withoutTask(board, 1).stickies[0]!.doneCount).toBe(1);
    expect(withoutTask(board, 99)).toEqual(board);
  });
});

describe("orphanTasks (146 AC-9)", () => {
  it("dòng chờ của sticky không còn trên bảng, theo thứ tự ghi", () => {
    const items = [pending("x", "unsaved"), { ...pending("y", "unsaved"), stickyId: 9 }, { ...pending("z", "queued"), stickyId: 9 }];
    expect(titles(orphanTasks({ stickies: [sticky] }, items))).toEqual(["y", "z"]);
    expect(titles(orphanTasks({ stickies: [] }, items))).toEqual(["x", "y", "z"]);
  });
});

describe("focusAfterDelete (146 AC-5)", () => {
  const rows = (...ids: Array<number | null>) => ids.map((taskId, i) => ({ clientKey: `r${i}`, taskId }));

  it("dòng kế; dòng cuối thì dòng trước; bỏ qua dòng chưa có ⋯; không còn thì null (ô ghi nhanh)", () => {
    expect(focusAfterDelete(rows(1, 2, 3), "r1")).toBe("r2");
    expect(focusAfterDelete(rows(1, 2, 3), "r2")).toBe("r1");
    expect(focusAfterDelete(rows(1, 2, null, 4), "r1")).toBe("r3");
    expect(focusAfterDelete(rows(1, 2, null), "r1")).toBe("r0");
    expect(focusAfterDelete(rows(null, 2), "r1")).toBeNull();
    expect(focusAfterDelete(rows(1), "r0")).toBeNull();
  });
});

describe("việc đã xong gập lại (146 AC-11)", () => {
  const doneAt = (i: number) => `2026-01-02T00:00:${String(i).padStart(2, "0")}.000Z`;
  /** 20 việc xong gần nhất trên bảng, tổng thật 25. */
  const many: StickyDto = { ...sticky, doneCount: 25, tasks: [task(100), ...Array.from({ length: 20 }, (_, i) => task(i + 1, doneAt(i + 6)))] };

  it("số đã xong cộng hoặc trừ ý định tick khác với bảng đang có, không đếm hai lần", () => {
    expect(stickyView(many, [], new Map()).doneCount).toBe(25);
    expect(stickyView(many, [], new Map([[100, true]])).doneCount).toBe(26);
    expect(stickyView(many, [], new Map([[1, false]])).doneCount).toBe(24);
    expect(stickyView(many, [], new Map([[100, false], [1, true]])).doneCount).toBe(25);
  });

  it("gập còn 3, mở hiện 20 và nói số cũ hơn", () => {
    const view = stickyView(many, [], new Map());
    const collapsed = doneSection(view, false);
    expect(collapsed.rows.map((r) => r.title)).toEqual(["t20", "t19", "t18"]);
    expect(collapsed).toMatchObject({ canToggle: true, older: 0 });
    const expanded = doneSection(view, true);
    expect(expanded.rows).toHaveLength(20);
    expect(expanded).toMatchObject({ canToggle: true, older: 5 });
  });

  it("đang tick thêm thì vẫn tối đa 20 dòng", () => {
    const view = stickyView(many, [], new Map([[100, true]]));
    expect(doneSection(view, true).rows.map((r) => r.title).slice(0, 2)).toEqual(["t100", "t20"]);
    expect(doneSection(view, true)).toMatchObject({ older: 6 });
    expect(doneSection(view, true).rows).toHaveLength(20);
  });

  it("từ 3 việc xong trở xuống thì không có nút", () => {
    const few: StickyDto = { ...sticky, doneCount: 3, tasks: [1, 2, 3].map((i) => task(i, doneAt(i))) };
    expect(doneSection(stickyView(few, [], new Map()), false)).toMatchObject({ canToggle: false, older: 0 });
  });
});
