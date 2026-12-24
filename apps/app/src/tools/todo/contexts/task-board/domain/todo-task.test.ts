import { describe, expect, it } from "vitest";
import { doneDecision, MAX_OPEN_TASKS, openTaskLimitReached, orderTasks, parseTaskTitle, subtasksOpen, type TodoTask } from "./todo-task.ts";

describe("145 tên việc (AC-8)", () => {
  it("bỏ khoảng trắng hai đầu, giữ nguyên nội dung", () => {
    expect(parseTaskTitle("  Họp 1-1  ")).toEqual({ ok: true, title: "Họp 1-1" });
    expect(parseTaskTitle("<b>x</b> 日本語 https://a.b")).toEqual({ ok: true, title: "<b>x</b> 日本語 https://a.b" });
  });

  it("1–200 ký tự đếm theo ký tự Unicode", () => {
    expect(parseTaskTitle("  ")).toEqual({ ok: false });
    expect(parseTaskTitle("a".repeat(200))).toMatchObject({ ok: true });
    expect(parseTaskTitle("😀".repeat(200))).toMatchObject({ ok: true });
    expect(parseTaskTitle("a".repeat(201))).toEqual({ ok: false });
  });

  it("một dòng, không ký tự điều khiển", () => {
    expect(parseTaskTitle("a\nb")).toEqual({ ok: false });
    expect(parseTaskTitle("a\u0001b")).toEqual({ ok: false });
  });

  it("tối đa 200 việc chưa xong mỗi sticky", () => {
    expect(MAX_OPEN_TASKS).toBe(200);
    expect(openTaskLimitReached(199)).toBe(false);
    expect(openTaskLimitReached(200)).toBe(true);
  });
});

describe("145 doneDecision (AC-18)", () => {
  const t1 = "2026-12-22T03:00:00.000Z";
  const t2 = "2026-12-22T04:00:00.000Z";

  it("lần đầu báo xong lấy giờ hiện tại", () => {
    expect(doneDecision(null, true, t1)).toEqual({ changed: true, doneAt: t1 });
  });
  it("báo xong lần nữa không đổi doneAt", () => {
    expect(doneDecision(t1, true, t2)).toEqual({ changed: false, doneAt: t1 });
  });
  it("bỏ tick về null; bỏ tick việc chưa xong không đổi gì", () => {
    expect(doneDecision(t1, false, t2)).toEqual({ changed: true, doneAt: null });
    expect(doneDecision(null, false, t2)).toEqual({ changed: false, doneAt: null });
  });
});

describe("145 thứ tự việc", () => {
  const task = (id: number, doneAt: string | null, position = id): TodoTask => ({ id, stickyId: 1, title: `v${id}`, clientKey: "k", createdAt: "2026-12-22T00:00:00.000Z", doneAt, position, deletedAt: null });

  it("chưa xong theo (position, id), đã xong đứng cuối, xong gần nhất trước", () => {
    const tasks = [task(5, "2026-12-22T01:00:00.000Z"), task(4, null), task(1, "2026-12-22T02:00:00.000Z"), task(2, null), task(6, "2026-12-22T01:00:00.000Z")];
    expect(orderTasks(tasks).map((t) => t.id)).toEqual([2, 4, 1, 6, 5]);
  });

  it("146: việc chưa xong theo position, bằng position thì id nhỏ trước", () => {
    expect(orderTasks([task(1, null, 3), task(3, null, 1), task(2, null, 1)]).map((t) => t.id)).toEqual([2, 3, 1]);
  });
});

describe("157 việc gốc", () => {
  it("AC-5: còn việc con chưa xong thì chưa tick được", () => {
    expect(subtasksOpen(1)).toBe(true);
    expect(subtasksOpen(0)).toBe(false);
  });
});
