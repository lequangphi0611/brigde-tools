import { describe, expect, it } from "vitest";
import type { StickyDto, TaskDto } from "./api.ts";
import { checkStickyName, checkTaskTitle, doneSection, focusAfterDelete, holdEditing, leastUsedColor, skipRename, orphanTasks, stickyView, withNewTask, withoutTask, withSticky, withTask, neighbourOf, arrangeTargets, topTarget, isPlaced, withPlacedTask, retryableKeys, isStickyPlaced, withPlacedSticky, withTitle, withStickyEdit, withoutSticky, targetLabel, canFinish, cutName, menuKeys, menuStickyId } from "./board-logic.ts";
import type { PendingTask } from "./quick-add-queue.ts";

const task = (id: number, doneAt: string | null = null, position = id, stickyId = 1): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: "2026-01-01T00:00:00.000Z", doneAt, position });
const DONE_AT = "2026-01-02T00:00:00.000Z";
const PLAN = { day: "2026-12-08", items: [] };
const TODAY = { day: "2026-12-07", items: [{ kind: "task" as const, id: 1 }], previous: null };
const sticky: StickyDto = { id: 1, name: "s", color: 1, parent: null, position: 1, spot: null, doneCount: 1, tasks: [task(1), task(2), task(3, DONE_AT)] };
const other: StickyDto = { id: 2, name: "b", color: 2, parent: null, position: 2, spot: null, doneCount: 0, tasks: [] };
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
    const board = withSticky({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky] }, other);
    expect(board.stickies.map((s) => s.id)).toEqual([1, 2]);
    expect(withSticky(board, sticky).stickies).toHaveLength(2);
    const added = withNewTask(withNewTask(board, task(4)), task(4));
    expect(added.stickies[0]!.tasks.map((t) => t.id)).toEqual([1, 2, 4, 3]);
  });

  it("sticky và việc chưa xong xếp theo vị trí, bằng nhau thì id (146 AC-1)", () => {
    const board = withSticky({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [{ ...other, position: 1 }] }, { ...sticky, position: 5 });
    expect(board.stickies.map((s) => s.id)).toEqual([2, 1]);
    const moved: StickyDto = { ...sticky, tasks: [task(1, null, 9), task(2, null, 3), task(4, null, 3)] };
    expect(titles(stickyView(moved, [], new Map()).open)).toEqual(["t2", "t4", "t1"]);
  });

  it("câu trả lời tạo việc về muộn không bỏ tick của việc đã có trên bảng", () => {
    const board = withNewTask({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky] }, task(3));
    expect(board.stickies[0]!.tasks.find((t) => t.id === 3)?.doneAt).toBe(DONE_AT);
  });

  it("việc lưu xong đặt theo stickyId của server; đã có ở sticky khác thì giữ nguyên chỗ", () => {
    const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [sticky, other] };
    expect(withNewTask(board, task(4, null, 4, 2)).stickies[1]!.tasks.map((t) => t.id)).toEqual([4]);
    expect(withNewTask(board, task(1, null, 1, 2))).toEqual(board);
  });

  it("tick và xoá đổi số việc đã xong theo chênh lệch, không đếm hai lần (146 AC-11)", () => {
    const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [sticky] };
    const ticked = withTask(board, task(1, DONE_AT));
    expect(ticked.stickies[0]!.doneCount).toBe(2);
    expect(withTask(ticked, task(1, DONE_AT)).stickies[0]!.doneCount).toBe(2);
    expect(withTask(ticked, task(1)).stickies[0]!.doneCount).toBe(1);
    expect(withoutTask(board, 3).stickies[0]).toMatchObject({ doneCount: 0, tasks: [{ id: 1 }, { id: 2 }] });
    expect(withoutTask(board, 1).stickies[0]!.doneCount).toBe(1);
    expect(withoutTask(board, 99)).toEqual(board);
  });

  it("trả lời tick chỉ vá doneAt: không đè tên, vị trí, sticky mới hơn", () => {
    const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [{ ...sticky, tasks: [{ ...task(1), title: "Tên mới", position: 7 }, task(2)] }] };
    const ticked = withTask(board, { ...task(1, DONE_AT), title: "Tên cũ", position: 1, stickyId: 2 });
    expect(ticked.stickies[0]!.tasks.find((t) => t.id === 1)).toEqual({ ...task(1, DONE_AT), title: "Tên mới", position: 7 });
    expect(ticked.stickies[0]!.doneCount).toBe(2);
  });
});

describe("orphanTasks (146 AC-9)", () => {
  it("dòng chờ của sticky không còn trên bảng, theo thứ tự ghi", () => {
    const items = [pending("x", "unsaved"), { ...pending("y", "unsaved"), stickyId: 9 }, { ...pending("z", "queued"), stickyId: 9 }];
    expect(titles(orphanTasks({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky] }, items))).toEqual(["y", "z"]);
    expect(titles(orphanTasks({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [] }, items))).toEqual(["x", "y", "z"]);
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

describe("dòng đang sửa không bị gỡ (146 AC-2)", () => {
  const doneAt = (i: number) => `2026-01-02T00:00:0${i}.000Z`;
  const five: StickyDto = { ...sticky, doneCount: 5, tasks: [task(1), ...[2, 3, 4, 5, 6].map((id) => task(id, doneAt(id)))] };

  it("gập lại hay bị đẩy khỏi 3 dòng thì dòng đang sửa vẫn hiện, đúng thứ tự", () => {
    const view = stickyView(five, [], new Map());
    const section = doneSection(view, false, new Set(["k2"]));
    expect(section.rows.map((r) => r.title)).toEqual(["t6", "t5", "t4", "t2"]);
    expect(doneSection(view, true, new Set(["k2"])).rows).toHaveLength(5);
    expect(doneSection({ ...view, doneCount: 25 }, true, new Set(["k2"])).older).toBe(20);
  });

  it("việc đang sửa bị server cắt khỏi 20 việc xong gần nhất: giữ bằng bản chụp lúc mở ô", () => {
    const view = stickyView(five, [], new Map());
    const cut = { clientKey: "k99", title: "cũ", taskId: 99, reason: null, state: "done" as const };
    const held = holdEditing(view, new Map([["k99", cut], ["k2", view.done.at(-1)!]]));
    expect(held.done.map((r) => r.clientKey)).toEqual(["k6", "k5", "k4", "k3", "k2", "k99"]);
    expect(doneSection(held, false, new Set(["k99"])).rows.at(-1)).toBe(cut);
    expect(held.doneCount).toBe(view.doneCount);
    const open = { ...cut, clientKey: "k98", state: "open" as const };
    expect(holdEditing(view, new Map([["k98", open]])).open.map((r) => r.clientKey)).toEqual(["k1", "k98"]);
    expect(holdEditing(view, new Map())).toBe(view);
  });
});

describe("thứ tự vừa tick (146 AC-11)", () => {
  const three: StickyDto = { ...sticky, doneCount: 0, tasks: [task(1), task(2), task(3)] };

  it("việc tick sau cùng đứng đầu, không theo id", () => {
    const view = stickyView(three, [], new Map([[3, true], [1, true]]), [3, 1]);
    expect(titles(view.done)).toEqual(["t1", "t3"]);
  });

  it("việc tick trước còn chờ không nhảy lên trên việc tick sau đã lưu xong", () => {
    const saved: StickyDto = { ...three, doneCount: 1, tasks: [task(1), task(2), task(3, DONE_AT)] };
    expect(titles(stickyView(saved, [], new Map([[1, true]]), [1, 3]).done)).toEqual(["t3", "t1"]);
  });
});

describe("skipRename (146 AC-2)", () => {
  it("lần lưu đầu: chữ bằng tên lúc mở hoặc tên đang có thì đóng, không gửi", () => {
    expect(skipRename("Cũ", "Cũ", "Của tab khác", false)).toBe(true);
    expect(skipRename("Của tab khác", "Cũ", "Của tab khác", false)).toBe(true);
    expect(skipRename("Mới", "Cũ", "Cũ", false)).toBe(false);
  });

  it("đã gửi một lần thì luôn gửi: có thể server đang giữ tên khác", () => {
    expect(skipRename("Cũ", "Cũ", "Cũ", true)).toBe(false);
  });
});

describe("neighbourOf (146 AC-29)", () => {
  it.each([
    [[1, 2, 3], [1, 3], 2, 3],
    [[1, 2], [1], 2, 1],
    [[1, 2, 3], [3], 1, 3],
    [[1], [], 1, null],
    [[1, 2, 3], [1], 2, 1],
    [[1, 2], [1, 2], 9, null],
  ])("trước %j, còn %j, mất %i → %s", (before, after, gone, expected) => {
    expect(neighbourOf(before, after, gone)).toBe(expected);
  });
});

describe("sắp xếp (146 AC-17, AC-18, AC-20)", () => {
  it.each([
    [1, { index: 0, count: 3, up: null, down: { beforeId: 3 } }],
    [2, { index: 1, count: 3, up: { beforeId: 1 }, down: { beforeId: null } }],
    [3, { index: 2, count: 3, up: { beforeId: 2 }, down: null }],
    [9, null],
  ])("mốc của Lên, Xuống cho việc %i", (id, expected) => {
    expect(arrangeTargets([1, 2, 3], id)).toEqual(expected);
  });

  const s: StickyDto = { id: 1, name: "s", color: 1, parent: null, position: 1, spot: null, doneCount: 1, tasks: [task(1), task(2), task(3), task(4, DONE_AT)] };
  const t: StickyDto = { id: 2, name: "t", color: 1, parent: null, position: 2, spot: null, doneCount: 0, tasks: [task(5, null, 1, 2)] };
  const idsOf = (board: { stickies: readonly StickyDto[] }) => board.stickies.map((x) => x.tasks.map((y) => y.id));

  it("đặt trước mốc và cuối, tính lại position để xếp lại không trả về thứ tự cũ; làm lại cho cùng kết quả", () => {
    const command = { taskId: 3, stickyId: 1, beforeId: 1 };
    const moved = withPlacedTask({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [s, t] }, command);
    expect(idsOf(moved)).toEqual([[3, 1, 2, 4], [5]]);
    expect(idsOf(withPlacedTask(moved, command))).toEqual(idsOf(moved));
    expect(stickyView(moved.stickies[0]!, [], new Map()).open.map((r) => r.taskId)).toEqual([3, 1, 2]);
    expect(idsOf(withPlacedTask(moved, { taskId: 3, stickyId: 1, beforeId: null }))[0]).toEqual([1, 2, 3, 4]);
  });

  it("chuyển sticky đổi stickyId và số việc đã xong hai bên", () => {
    const moved = withPlacedTask({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [s, t] }, { taskId: 4, stickyId: 2, beforeId: null });
    expect(idsOf(moved)).toEqual([[1, 2, 3], [5, 4]]);
    expect(moved.stickies.map((x) => x.doneCount)).toEqual([0, 1]);
    expect(moved.stickies[1]!.tasks[1]!.stickyId).toBe(2);
  });

  it("thiếu việc, sticky đích hay mốc thì giữ nguyên bảng", () => {
    const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [s, t] };
    for (const command of [{ taskId: 9, stickyId: 1, beforeId: null }, { taskId: 1, stickyId: 9, beforeId: null }, { taskId: 1, stickyId: 2, beforeId: 2 }]) {
      expect(withPlacedTask(board, command)).toBe(board);
    }
  });

  it("isPlaced: đọc lại bảng thấy đúng chỗ đã xin", () => {
    const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [s, t] };
    expect(isPlaced(board, { taskId: 1, stickyId: 1, beforeId: 2 })).toBe(true);
    expect(isPlaced(board, { taskId: 2, stickyId: 1, beforeId: 1 })).toBe(false);
    expect(isPlaced(board, { taskId: 5, stickyId: 2, beforeId: null })).toBe(true);
    expect(isPlaced(board, { taskId: 1, stickyId: 2, beforeId: null })).toBe(false);
    expect(isPlaced(board, { taskId: 1, stickyId: 1, beforeId: null })).toBe(false);
  });
});


describe("Thử lại tất cả (146 AC-23)", () => {
  it("chỉ lấy dòng chưa lưu, theo thứ tự hiện, bỏ dòng đã lưu rồi bị xoá", () => {
    const items: PendingTask[] = [pending("x", "unsaved"), { ...pending("y", "unsaved"), reason: "task_deleted" }, pending("z", "queued"), pending("w", "unsaved")];
    expect(retryableKeys(stickyView(sticky, items, new Map()))).toEqual(["x", "w"]);
  });
});

describe("đặt chỗ sticky (146 AC-19)", () => {
  const at = (id: number, position: number): StickyDto => ({ ...other, id, position });
  const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [at(1, 1), at(2, 2), at(3, 5)] };
  const ids = (b: { readonly stickies: readonly StickyDto[] }) => b.stickies.map((s) => s.id);

  it("trước mốc hoặc xuống cuối; làm lại cho cùng thứ tự; position tăng dần không trùng", () => {
    const moved = withPlacedSticky(board, { stickyId: 3, beforeId: 2 });
    expect(ids(moved)).toEqual([1, 3, 2]);
    expect(ids(withPlacedSticky(moved, { stickyId: 3, beforeId: 2 }))).toEqual([1, 3, 2]);
    expect(new Set(moved.stickies.map((s) => s.position)).size).toBe(3);
    expect(ids(withPlacedSticky(board, { stickyId: 1, beforeId: null }))).toEqual([2, 3, 1]);
    expect(isStickyPlaced(moved, { stickyId: 3, beforeId: 2 })).toBe(true);
    expect(isStickyPlaced(board, { stickyId: 3, beforeId: 2 })).toBe(false);
    expect(isStickyPlaced(board, { stickyId: 3, beforeId: null })).toBe(true);
  });

  it("thiếu sticky hay mốc thì giữ nguyên", () => {
    expect(withPlacedSticky(board, { stickyId: 9, beforeId: null })).toBe(board);
    expect(withPlacedSticky(board, { stickyId: 1, beforeId: 9 })).toBe(board);
  });
});

describe("vá cache giữ Hôm nay (147 AC-11)", () => {
  const board = { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies: [sticky, other] };
  it.each([
    ["withSticky", withSticky(board, other)],
    ["withNewTask", withNewTask(board, task(4))],
    ["withTask", withTask(board, task(1, DONE_AT))],
    ["withTitle", withTitle(board, 1, "mới")],
    ["withStickyEdit", withStickyEdit(board, 1, "mới", 3)],
    ["withoutTask", withoutTask(board, 1)],
    ["withoutSticky", withoutSticky(board, 1)],
    ["withPlacedTask", withPlacedTask(board, { taskId: 2, stickyId: 2, beforeId: null })],
    ["withPlacedSticky", withPlacedSticky(board, { stickyId: 2, beforeId: 1 })],
  ])("%s", (_name, next) => {
    expect(next).not.toBe(board);
    expect(next.today).toBe(TODAY);
  });
});

describe("targetLabel (157 AC-11, AC-18)", () => {
  it("sticky con kèm sticky chứa việc gốc; mỗi tên cắt riêng ở 40 ký tự", () => {
    expect(targetLabel({ name: "Chung", from: null })).toBe("Chung");
    expect(targetLabel({ name: "😀".repeat(41), from: { stickyName: "y".repeat(40) } })).toBe(`${"😀".repeat(40)}… (từ ${"y".repeat(40)})`);
  });
});

describe("phần Đã xong luôn kèm việc gốc khi mở, nút Xong việc gốc (158 AC-1, AC-5)", () => {
  const row = (n: number) => ({ clientKey: `k${n}`, title: `t${n}`, taskId: n, state: "done" as const, reason: null });
  const view = { done: Array.from({ length: 21 }, (_, i) => row(i)), doneCount: 26 };

  it("việc gốc đang ẩn sticky con bị gập như mọi việc, mở ra thì luôn thấy và không bị đếm là cũ hơn", () => {
    const keys = (expanded: boolean) => doneSection(view, expanded, new Set(), new Set(["k20"])).rows.map((r) => r.clientKey);
    expect(keys(false)).toEqual(["k0", "k1", "k2"]);
    expect(keys(true)).toHaveLength(21);
    expect(doneSection(view, true, new Set(), new Set(["k20"])).older).toBe(5);
  });

  it("chỉ có nút khi việc con đã xong hết, việc gốc chưa xong và không có gì chưa lưu", () => {
    const ready = { rootDone: false, progress: { done: 2, total: 2 }, waitingCount: 0, ticking: false, writing: false };
    expect(canFinish(ready)).toBe(true);
    expect(canFinish({ ...ready, rootDone: true })).toBe(false);
    expect(canFinish({ ...ready, progress: { done: 0, total: 0 } })).toBe(false);
    expect(canFinish({ ...ready, progress: { done: 1, total: 2 } })).toBe(false);
    expect(canFinish({ ...ready, waitingCount: 1 })).toBe(false);
    expect(canFinish({ ...ready, ticking: true })).toBe(false);
    expect(canFinish({ ...ready, writing: true })).toBe(false);
  });

  it("tên dài hơn mức thì cắt kèm …", () => {
    expect(cutName("x".repeat(61), 60)).toBe(`${"x".repeat(60)}…`);
    expect(cutName("x".repeat(60), 60)).toBe("x".repeat(60));
  });
});

describe("menu đang mở thuộc sticky nào (158)", () => {
  it("menu của sticky và của dòng; dải Hôm nay và không mở gì thì không thuộc sticky nào", () => {
    expect(menuStickyId(menuKeys.sticky(7))).toBe(7);
    expect(menuStickyId(menuKeys.task(7, "a:b"))).toBe(7);
    expect(menuStickyId(menuKeys.today("2026-12-07", 7))).toBeNull();
    expect(menuStickyId(null)).toBeNull();
  });
});

describe("topTarget", () => {
  it("đặt trước việc đầu tiên", () => {
    expect(topTarget([4, 7, 9], 9)).toEqual({ beforeId: 4 });
    expect(topTarget([4, 7, 9], 7)).toEqual({ beforeId: 4 });
  });

  it("đang đứng đầu hay không có trong danh sách thì không đi được", () => {
    expect(topTarget([4, 7, 9], 4)).toBeNull();
    expect(topTarget([4, 7, 9], 5)).toBeNull();
    expect(topTarget([], 5)).toBeNull();
  });
});

describe("194 khoá menu của mục trong khu Ngày mai", () => {
  it("kèm ngày, khác menu của dải, không thuộc sticky nào", () => {
    expect(menuKeys.plan("2026-12-02", 3)).not.toBe(menuKeys.today("2026-12-02", 3));
    expect(menuKeys.plan("2026-12-02", 3)).not.toBe(menuKeys.plan("2026-12-03", 3));
    expect(menuStickyId(menuKeys.plan("2026-12-02", 3))).toBeNull();
  });
});
