import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto, TaskDto, TodayDto } from "./api.ts";
import { withCommand } from "./board-command.ts";
import { countSource, dayLabel, focusAfterRechoose, isTodayChosen, isTodayPlaced, listOf, neighbourAfterRemove, openTodayCount, orderMoves, planTitleOf, planView, previousTitle, taskPlanOf, taskTodayOf, todayView, withPlacedToday, withTodayChoice } from "./today-logic.ts";

const DAY = "2026-12-07";
const DONE_AT = "2026-12-07T01:00:00.000Z";
const task = (id: number, doneAt: string | null = null, stickyId = 1): TaskDto => ({ id, stickyId, title: `t${id}`, clientKey: `k${id}`, createdAt: DONE_AT, doneAt, position: id });
const sticky = (id: number, name: string, tasks: TaskDto[]): StickyDto => ({ id, name, color: id, parent: null, position: id, spot: null, doneCount: 0, tasks });
const refs = (...ids: number[]) => ids.map((id) => ({ kind: "task" as const, id }));
const PLAN_DAY = "2026-12-08";
const boardOf = (today: Partial<TodayDto>, ...done: number[]): BoardDto => {
  const t = (id: number, stickyId = 1) => task(id, done.includes(id) ? DONE_AT : null, stickyId);
  return { stickies: [sticky(1, "Chung", [t(1), t(2), t(3), t(4), t(5)]), sticky(2, "Dự án", [t(6, 2)])], layout: "grid", today: { day: DAY, items: [], previous: null, ...today }, plan: { day: PLAN_DAY, items: [] }, signals: [] };
};
const view = (board: BoardDto, intents: ReadonlyMap<number, boolean> = new Map()) => todayView(board, intents);
const shape = (board: BoardDto, intents?: ReadonlyMap<number, boolean>) => view(board, intents).items.map((i) => [i.taskId, i.rank]);

describe("dải Hôm nay (147 AC-1, AC-5)", () => {
  it("theo thứ tự đã lưu, kèm tên và màu sticky; đánh số 1, 2…", () => {
    expect(view(boardOf({ items: refs(6, 2) })).items).toEqual([
      { taskId: 6, stickyId: 2, title: "t6", stickyName: "Dự án", color: 2, done: false, openChildren: 0, rank: 1 },
      { taskId: 2, stickyId: 1, title: "t2", stickyName: "Chung", color: 1, done: false, openChildren: 0, rank: 2 },
    ]);
  });

  it("mục đã xong xuống cuối, hết số; tham chiếu không còn trên bảng thì không vẽ", () => {
    expect(shape(boardOf({ items: refs(1, 99, 2, 3) }, 1))).toEqual([[2, 1], [3, 2], [1, null]]);
  });

  it("tính cả lần tick chưa trả lời", () => {
    const board = boardOf({ items: refs(1, 2, 3) }, 3);
    expect(shape(board, new Map([[1, true], [3, false]]))).toEqual([[2, 1], [3, 2], [1, null]]);
  });
});

describe("câu nhắc quá ba việc (147 AC-6)", () => {
  it("chỉ đếm việc chưa xong", () => {
    expect(view(boardOf({ items: refs(1, 2, 3) })).reminder).toBeNull();
    expect(view(boardOf({ items: refs(1, 2, 3, 4) })).reminder).toBe(4);
    expect(view(boardOf({ items: refs(1, 2, 3, 4) }), new Map([[1, true]])).reminder).toBeNull();
    expect(view(boardOf({ items: refs(1, 2, 3, 4, 5, 6) }, 1, 2, 3)).reminder).toBeNull();
  });
});

describe("việc hôm trước (147 AC-7, AC-8)", () => {
  const previous = { day: "2026-12-04", items: refs(1, 2, 3, 99, 6) };
  const ids = (board: BoardDto, intents?: ReadonlyMap<number, boolean>) => view(board, intents).previous?.rows.map((r) => r.taskId) ?? null;

  it("việc chưa xong còn trên bảng, chưa có trong hôm nay, theo thứ tự hôm đó", () => {
    expect(ids(boardOf({ previous, items: refs(3) }, 1))).toEqual([2, 6]);
    expect(ids(boardOf({ previous }), new Map([[2, true]]))).toEqual([1, 3, 6]);
    expect(view(boardOf({ previous })).previous?.day).toBe("2026-12-04");
  });

  it("dải đủ 3 mục, kể cả đã xong, thì gập được mà vẫn giữ đủ việc", () => {
    expect(view(boardOf({ previous, items: refs(4, 5) }, 4)).previous?.foldable).toBe(false);
    const full = view(boardOf({ previous, items: refs(4, 5, 6) }, 4)).previous;
    expect(full).toMatchObject({ foldable: true });
    expect(full?.rows.map((r) => r.taskId)).toEqual([1, 2, 3]);
  });

  it("lọc ra rỗng thì không vẽ", () => {
    expect(ids(boardOf({ previous: { day: "2026-12-04", items: refs(1, 99) } }, 1))).toBeNull();
    expect(ids(boardOf({}))).toBeNull();
  });
});

describe("nút và dấu số của một việc trong sticky (147 AC-1, AC-3)", () => {
  const today = view(boardOf({ items: refs(2, 1, 3) }, 3));

  it("việc đang ở Hôm nay: có số; chưa ở: vị trí sẽ vào là cuối các việc chưa xong", () => {
    expect(taskTodayOf(today, 1, false)).toEqual({ chosen: true, rank: 2, position: 2 });
    expect(taskTodayOf(today, 4, false)).toEqual({ chosen: false, rank: null, position: 3 });
  });

  it("việc đã xong: không đưa vào được; đang ở Hôm nay thì vẫn bỏ ra được, không số", () => {
    expect(taskTodayOf(today, 4, true)).toBeNull();
    expect(taskTodayOf(today, 3, true)).toEqual({ chosen: true, rank: null, position: 3 });
  });
});

describe("focus sau “Chọn lại” (147 AC-8)", () => {
  const before = (items: number[], left: number[]) => view(boardOf({ items: refs(...items), previous: { day: "2026-12-04", items: refs(...left) } }));

  it("còn việc trong danh sách: “Chọn lại” của việc kế, dòng cuối thì việc ngay trên", () => {
    expect(focusAfterRechoose(before([], [1, 2, 3]), 2, false)).toEqual({ kind: "rechoose", taskId: 3 });
    expect(focusAfterRechoose(before([], [1, 2, 3]), 3, false)).toEqual({ kind: "rechoose", taskId: 2 });
  });

  it("danh sách hết hoặc sẽ gập vì dải đủ 3 mục: ⋯ của mục vừa vào dải; đã tự mở thì ở lại danh sách", () => {
    expect(focusAfterRechoose(before([], [1]), 1, false)).toEqual({ kind: "item", taskId: 1 });
    expect(focusAfterRechoose(before([4, 5], [1, 2]), 1, false)).toEqual({ kind: "item", taskId: 1 });
    expect(focusAfterRechoose(before([4, 5], [1, 2]), 1, true)).toEqual({ kind: "rechoose", taskId: 2 });
  });
});

describe("thứ, ngày theo chuỗi ngày của server (147 AC-2, AC-9)", () => {
  it.each([
    ["2026-12-01", "Thứ Ba 01/12"],
    ["2026-12-06", "Chủ nhật 06/12"],
    ["2026-12-07", "Thứ Hai 07/12"],
  ])("%s → %s", (day, label) => expect(dayLabel(day)).toBe(label));

  it("đúng hôm qua thì ghi 'Hôm qua', còn lại ghi thứ và ngày", () => {
    expect(previousTitle("2026-12-02", "2026-12-01", 1)).toBe("Hôm qua còn 1 việc chưa xong");
    expect(previousTitle("2027-01-01", "2026-12-31", 2)).toBe("Hôm qua còn 2 việc chưa xong");
    expect(previousTitle("2026-12-07", "2026-12-04", 3)).toBe("Thứ Sáu 04/12 còn 3 việc chưa xong");
  });
});

describe("lệnh Hôm nay áp lên bảng (147 AC-9, AC-12)", () => {
  const ids = (board: BoardDto) => board.today.items.map((i) => i.id);
  const board = () => boardOf({ items: refs(1, 2, 3) });

  it("đưa vào đứng cuối, đưa lại không đổi; bỏ ra", () => {
    expect(ids(withTodayChoice(board(), { day: DAY, taskId: 6, chosen: true }))).toEqual([1, 2, 3, 6]);
    expect(ids(withTodayChoice(board(), { day: DAY, taskId: 1, chosen: true }))).toEqual([1, 2, 3]);
    expect(ids(withTodayChoice(board(), { day: DAY, taskId: 2, chosen: false }))).toEqual([1, 3]);
  });

  it("đặt trước mốc, hoặc cuối", () => {
    expect(ids(withPlacedToday(board(), { day: DAY, taskId: 3, beforeId: 1 }))).toEqual([3, 1, 2]);
    expect(ids(withPlacedToday(board(), { day: DAY, taskId: 1, beforeId: null }))).toEqual([2, 3, 1]);
  });

  it("thiếu mục hay mốc thì giữ nguyên", () => {
    const before = board();
    expect(withPlacedToday(before, { day: DAY, taskId: 9, beforeId: null })).toBe(before);
    expect(withPlacedToday(before, { day: DAY, taskId: 1, beforeId: 9 })).toBe(before);
  });

  it("bảng đã sang ngày khác thì không đổi", () => {
    const before = board();
    expect(withTodayChoice(before, { day: "2026-12-06", taskId: 6, chosen: true })).toBe(before);
    expect(withPlacedToday(before, { day: "2026-12-06", taskId: 3, beforeId: 1 })).toBe(before);
  });

  it("đọc lại đã đúng điều vừa xin chưa", () => {
    expect(isTodayChosen(board(), { day: DAY, taskId: 1, chosen: true })).toBe(true);
    expect(isTodayChosen(board(), { day: DAY, taskId: 6, chosen: true })).toBe(false);
    expect(isTodayChosen(board(), { day: DAY, taskId: 6, chosen: false })).toBe(true);
    expect(isTodayPlaced(board(), { day: DAY, taskId: 1, beforeId: 2 })).toBe(true);
    expect(isTodayPlaced(board(), { day: DAY, taskId: 3, beforeId: null })).toBe(true);
    expect(isTodayPlaced(board(), { day: DAY, taskId: 3, beforeId: 1 })).toBe(false);
  });
});

describe("việc gốc trong dải (157 AC-12)", () => {
  it("việc con mang tên việc gốc và màu sticky chủ đề; việc gốc biết còn mấy việc con", () => {
    const board = boardOf({ items: refs(11, 1) });
    const child: StickyDto = { id: 9, name: null, color: null, parent: { kind: "task", id: 1 }, position: 9, spot: null, doneCount: 1, tasks: [task(11, null, 9)] };
    expect(view({ ...board, stickies: [...board.stickies, child] }).items.map((i) => [i.stickyName, i.color, i.openChildren])).toEqual([
      ["t1", 1, 0],
      ["Chung", 1, 1],
    ]);
  });
});

describe("kế hoạch ngày mai (194)", () => {
  const withPlan = (board: BoardDto, items: number[], day = PLAN_DAY): BoardDto => ({ ...board, plan: { day, items: refs(...items) } });
  const planIds = (board: BoardDto) => board.plan.items.map((i) => i.id);
  const todayIds = (board: BoardDto) => board.today.items.map((i) => i.id);

  it("AC-1: theo thứ tự đã lưu, đánh số, kèm chủ đề", () => {
    const view = planView(withPlan(boardOf({}), [6, 2]), new Map());
    expect(view.items).toEqual([
      { taskId: 6, stickyId: 2, title: "t6", stickyName: "Dự án", color: 2, done: false, openChildren: 0, rank: 1 },
      { taskId: 2, stickyId: 1, title: "t2", stickyName: "Chung", color: 1, done: false, openChildren: 0, rank: 2 },
    ]);
    expect([view.day, view.reminder]).toEqual([PLAN_DAY, null]);
  });

  it("AC-3: chỉ cách một ngày mới là “Ngày mai”", () => {
    expect(planView(boardOf({}), new Map()).tomorrow).toBe(true);
    expect(planView(withPlan(boardOf({ day: "2026-12-04" }), [], "2026-12-07"), new Map()).tomorrow).toBe(false);
  });

  it("AC-8: ẩn việc đang tick và đã xong, hiện lại khi đang bỏ tick; số đánh lại", () => {
    const board = withPlan(boardOf({}, 3), [1, 2, 3, 99]);
    const shown = (intents: ReadonlyMap<number, boolean>) => planView(board, intents).items.map((i) => [i.taskId, i.rank]);
    expect(shown(new Map())).toEqual([[1, 1], [2, 2]]);
    expect(shown(new Map([[1, true]]))).toEqual([[2, 1]]);
    expect(shown(new Map([[3, false]]))).toEqual([[1, 1], [2, 2], [3, 3]]);
  });

  it("AC-10: nhắc khi hơn ba", () => {
    expect(planView(withPlan(boardOf({}), [1, 2, 3]), new Map()).reminder).toBeNull();
    expect(planView(withPlan(boardOf({}), [1, 2, 3, 4]), new Map()).reminder).toBe(4);
  });

  it("AC-3: tiêu đề là “Ngày mai” kèm thứ và ngày, hoặc chỉ thứ và ngày", () => {
    expect(planTitleOf(planView(boardOf({}), new Map()))).toEqual({ title: "Ngày mai", date: "Thứ Ba 08/12" });
    expect(planTitleOf(planView(withPlan(boardOf({ day: "2026-12-04" }), [], "2026-12-07"), new Map()))).toEqual({ title: "Thứ Hai 07/12", date: null });
  });

  it("AC-1: mục kế hoạch của một việc; việc đã xong không có", () => {
    const board = withPlan(boardOf({}), [6, 2]);
    const of = (taskId: number, done = false) => taskPlanOf(planView(board, new Map()), view(board), taskId, done);
    expect(of(2)).toEqual({ chosen: true, position: 2, keepsToday: false });
    expect(of(1)).toEqual({ chosen: false, position: 3, keepsToday: false });
    expect(of(1, true)).toBeNull();
  });

  it("197 AC-3, AC-5: dòng nhắc khi việc ở Hôm nay mà chưa có kế hoạch; dấu theo `chosen`", () => {
    const board = withPlan(boardOf({ items: refs(1, 2) }), [2, 3]);
    const of = (taskId: number) => taskPlanOf(planView(board, new Map()), view(board), taskId, false);
    expect(of(1)).toMatchObject({ chosen: false, keepsToday: true });
    expect(of(2)).toMatchObject({ chosen: true, keepsToday: false });
    expect(of(3)).toMatchObject({ chosen: true, keepsToday: false });
    expect(of(4)).toMatchObject({ chosen: false, keepsToday: false });
  });

  it("AC-9: việc đã có kế hoạch rời danh sách việc hôm trước, bỏ kế hoạch thì trở lại", () => {
    const previous = { day: "2026-12-04", items: refs(1, 2) };
    const rows = (board: BoardDto) => view(board).previous?.rows.map((r) => r.taskId) ?? null;
    expect(rows(withPlan(boardOf({ previous }), [1]))).toEqual([2]);
    expect(rows(withPlan(boardOf({ previous }), [1, 2]))).toBeNull();
    expect(rows(boardOf({ previous }))).toEqual([1, 2]);
  });

  it("AC-11: lệnh vá đúng danh sách có ngày trùng lệnh, không đụng danh sách kia", () => {
    const board = withPlan(boardOf({ items: refs(1) }), [1, 2]);
    expect(listOf(board, DAY)).toBe(board.today);
    expect(listOf(board, PLAN_DAY)).toBe(board.plan);
    expect(listOf(board, "2026-12-09")).toBeNull();

    const added = withTodayChoice(board, { day: PLAN_DAY, taskId: 3, chosen: true });
    expect([todayIds(added), planIds(added)]).toEqual([[1], [1, 2, 3]]);
    const removed = withTodayChoice(board, { day: PLAN_DAY, taskId: 1, chosen: false });
    expect([todayIds(removed), planIds(removed)]).toEqual([[1], [2]]);
    const placed = withPlacedToday(board, { day: PLAN_DAY, taskId: 2, beforeId: 1 });
    expect([todayIds(placed), planIds(placed)]).toEqual([[1], [2, 1]]);
    expect(planIds(withTodayChoice(board, { day: DAY, taskId: 3, chosen: true }))).toEqual([1, 2]);
    expect(withTodayChoice(board, { day: "2026-12-09", taskId: 3, chosen: true })).toBe(board);
    expect(withPlacedToday(board, { day: "2026-12-09", taskId: 2, beforeId: 1 })).toBe(board);

    expect(isTodayChosen(added, { day: PLAN_DAY, taskId: 3, chosen: true })).toBe(true);
    expect(isTodayChosen(added, { day: DAY, taskId: 3, chosen: true })).toBe(false);
    expect(isTodayPlaced(placed, { day: PLAN_DAY, taskId: 2, beforeId: 1 })).toBe(true);
    expect(isTodayPlaced(placed, { day: "2026-12-09", taskId: 2, beforeId: 1 })).toBe(false);
  });
});

describe("xếp và bỏ ra, chung cho dải và khu (147, 194 AC-6)", () => {
  it("bỏ ra: mục kế, không còn thì mục trên, hết mục thì không có", () => {
    expect(neighbourAfterRemove([1, 2, 3], 2)).toBe(3);
    expect(neighbourAfterRemove([1, 2, 3], 3)).toBe(2);
    expect(neighbourAfterRemove([1], 1)).toBeNull();
  });

  it("“Lên đầu”, “Lên”, “Xuống” kèm số thứ tự sẽ nhận; đầu, cuối thì không có", () => {
    expect(orderMoves([1, 2, 3], 3)).toEqual({ count: 3, top: { beforeId: 1, rank: 1 }, up: { beforeId: 2, rank: 2 }, down: null });
    expect(orderMoves([1, 2, 3], 1)).toEqual({ count: 3, top: null, up: null, down: { beforeId: 3, rank: 2 } });
    expect(orderMoves([1, 2], 9)).toBeNull();
  });
});

describe("số việc còn lại của Hôm nay ở menu (196 AC-2, AC-3, AC-4)", () => {
  it("bằng số việc được đánh số trong dải: bỏ việc đã xong và tham chiếu không còn trên bảng", () => {
    expect(openTodayCount(boardOf({}), new Map())).toBe(0);
    expect(openTodayCount(boardOf({ items: refs(1, 99, 2, 3) }, 1), new Map())).toBe(2);
    expect(openTodayCount(boardOf({ items: refs(1) }, 1), new Map())).toBe(0);
  });

  it("tính cả lần tick đang gửi", () => {
    const board = boardOf({ items: refs(1, 2, 3) }, 3);
    expect(openTodayCount(board, new Map([[1, true]]))).toBe(1);
    expect(openTodayCount(board, new Map([[3, false]]))).toBe(3);
  });

  it("tính cả lệnh đang gửi: đưa vào, bỏ ra; kế hoạch ngày mai và đổi chỗ không đổi số", () => {
    const board = boardOf({ items: refs(1, 2) });
    const count = (command: Parameters<typeof withCommand>[1]) => openTodayCount(withCommand(board, command), new Map());
    expect(count({ kind: "today-item", day: DAY, taskId: 3, chosen: true })).toBe(3);
    expect(count({ kind: "today-item", day: DAY, taskId: 2, chosen: false })).toBe(1);
    expect(count({ kind: "today-item", day: PLAN_DAY, taskId: 3, chosen: true })).toBe(2);
    expect(count({ kind: "today-place", day: DAY, taskId: 2, beforeId: 1 })).toBe(2);
    expect(count({ kind: "child", taskId: 1 })).toBe(2);
  });

  it("lấy từ bảng khi trang đang mở hoặc còn tick, lệnh đang gửi; còn lại hỏi server", () => {
    const idle = { pageOpen: false, ticking: false, arranging: false };
    expect(countSource(idle)).toBe("server");
    expect(countSource({ ...idle, pageOpen: true })).toBe("board");
    expect(countSource({ ...idle, ticking: true })).toBe("board");
    expect(countSource({ ...idle, arranging: true })).toBe("board");
  });
});
