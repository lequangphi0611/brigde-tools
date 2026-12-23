import { describe, expect, it } from "vitest";
import type { StickyDto, TaskDto } from "./api.ts";
import { checkStickyName, checkTaskTitle, leastUsedColor, stickyView, withNewTask, withSticky } from "./board-logic.ts";
import type { PendingTask } from "./quick-add-queue.ts";

const task = (id: number, doneAt: string | null = null): TaskDto => ({ id, title: `t${id}`, clientKey: `k${id}`, createdAt: "2026-01-01T00:00:00.000Z", doneAt });
const sticky: StickyDto = { id: 1, name: "s", color: 1, tasks: [task(1), task(2), task(3, "2026-01-02T00:00:00.000Z")] };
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
    const board = withSticky({ stickies: [sticky] }, { id: 2, name: "b", color: 2, tasks: [] });
    expect(board.stickies.map((s) => s.id)).toEqual([1, 2]);
    expect(withSticky(board, sticky).stickies).toHaveLength(2);
    const added = withNewTask(withNewTask(board, 1, task(4)), 1, task(4));
    expect(added.stickies[0]!.tasks.map((t) => t.id)).toEqual([1, 2, 4, 3]);
  });

  it("câu trả lời tạo việc về muộn không bỏ tick của việc đã có trên bảng", () => {
    const board = withNewTask({ stickies: [sticky] }, 1, task(3));
    expect(board.stickies[0]!.tasks.find((t) => t.id === 3)?.doneAt).toBe("2026-01-02T00:00:00.000Z");
  });
});
