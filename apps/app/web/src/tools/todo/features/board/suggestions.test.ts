import { describe, expect, it } from "vitest";
import type { BoardDto, SignalDto, StickyDto, TaskDto } from "./api.ts";
import { daysSinceMarked, refKey, suggest, takenRefs, taskCandidates, type Candidate, type SuggestionRef } from "./suggestions.ts";

const DAY = "2026-12-01";

type Extra = Partial<Omit<Candidate, "ref">>;
const make = (id: number | string, extra: Extra = {}, kind = "task"): Candidate => ({
  ref: { kind, id },
  title: `${kind} ${id}`,
  topic: { name: "s", color: 1 },
  done: false,
  due: null,
  important: false,
  importantAt: null,
  parent: null,
  ...extra,
});
const flagged = (at: string | null, extra: Extra = {}): Extra => ({ important: true, importantAt: at, ...extra });
const ref = (id: number | string, kind = "task"): SuggestionRef => ({ kind, id });
const keys = (list: readonly Candidate[]) => list.map((c) => refKey(c.ref));
const tasks = (...ids: number[]) => ids.map((id) => `task:${id}`);
const run = (list: readonly Candidate[], taken: readonly SuggestionRef[] = [], day = DAY) => {
  const { soon, important } = suggest(day, list, taken);
  return { soon: keys(soon), important: keys(important) };
};

describe("151a AC-1 hai nhóm", () => {
  it("hạn tới hôm nay cộng 3 ngày vào 'Sắp tới hạn'; có cờ không hạn vào nhóm kia; còn lại không gợi ý", () => {
    const list = [
      make(7),
      make(6, flagged(null, { due: "2026-12-20" })),
      make(5, { due: "2026-12-05" }),
      make(4, flagged("2026-11-30T00:00:00.000Z")),
      make(3, flagged(null, { due: "2026-12-04" })),
      make(2, { due: DAY }),
      make(1, { due: "2026-11-29" }),
    ];
    expect(run(list)).toEqual({ soon: tasks(1, 2, 3), important: tasks(4) });
  });

  it.each([
    ["2026-12-30", "2027-01-02", "2027-01-03"],
    ["2027-02-27", "2027-03-02", "2027-03-03"],
  ])("ranh giới 3 ngày qua tháng và năm: từ %s", (day, inside, outside) => {
    expect(run([make(1, { due: inside }), make(2, { due: outside })], [], day).soon).toEqual(tasks(1));
  });
});

describe("151a AC-3 thứ tự", () => {
  it("hạn tăng dần; cùng hạn thì việc có cờ trước, rồi thứ tự bảng", () => {
    const list = [make(1, { due: DAY }), make(2, flagged(null, { due: DAY })), make(3, { due: DAY }), make(4, { due: "2026-11-26" })];
    expect(run(list).soon).toEqual(tasks(4, 2, 1, 3));
  });

  it("mốc đánh dấu lâu nhất trước, chưa biết mốc thì cuối", () => {
    const list = [make(1, flagged(null)), make(2, flagged("2026-11-28T00:00:00.000Z")), make(3, flagged("2026-11-10T00:00:00.000Z"))];
    expect(run(list).important).toEqual(tasks(3, 2, 1));
  });
});

describe("151a AC-4 việc không gợi ý", () => {
  it("đã xong, đã ở Hôm nay hay việc hôm trước", () => {
    const list = [make(1, { due: DAY, done: true }), make(2, { due: DAY }), make(3, flagged(null)), make(4, { due: DAY })];
    expect(run(list, [ref(2), ref(3)])).toEqual({ soon: tasks(4), important: [] });
  });

  const P = make(1, { due: "2026-11-30" });
  const K = (extra: Extra) => make(2, { parent: ref(1), ...extra });

  it("việc gốc nhường việc con đủ điều kiện, đang ở Hôm nay hoặc là việc hôm trước", () => {
    expect(run([P, K({ due: DAY })]).soon).toEqual(tasks(2));
    expect(run([P, K(flagged(null))])).toEqual({ soon: [], important: tasks(2) });
    expect(run([P, K({})], [ref(2)]).soon).toEqual([]);
  });

  it("việc con không đủ điều kiện hay đã xong thì việc gốc vẫn được gợi ý", () => {
    expect(run([P, K({})]).soon).toEqual(tasks(1));
    expect(run([P, K({ due: DAY, done: true })], [ref(2)]).soon).toEqual(tasks(1));
    expect(run([P, K(flagged(null, { due: "2026-12-20" }))]).soon).toEqual(tasks(1));
  });

  it("việc gốc ở Hôm nay thì việc con vẫn được gợi ý", () => {
    expect(run([P, K({ due: DAY })], [ref(1)]).soon).toEqual(tasks(2));
  });

  it("ba tầng, tầng giữa không đủ điều kiện: chỉ gợi ý tầng dưới", () => {
    const M = make(3, { due: DAY, parent: ref(2) });
    expect(run([P, K({}), M]).soon).toEqual(tasks(3));
  });

  it("khoá là { kind, id }: kind khác task, và hai kind trùng id không đè nhau", () => {
    const list = [make(1, { due: DAY }), make(1, { due: DAY }, "issue"), make("I_9", { due: DAY, parent: ref(1) }, "issue")];
    expect(run(list).soon).toEqual(["issue:1", "issue:I_9"]);
    expect(run(list, [ref(1, "issue")]).soon).toEqual(["issue:I_9"]);
    expect(run([make(1, { due: DAY }), make(1, { due: DAY }, "issue")], [ref(1)]).soon).toEqual(["issue:1"]);
  });
});

describe("151a AC-2 số ngày đã đánh dấu theo ngày VN", () => {
  it.each([
    ["2026-11-19T03:00:00.000Z", 12],
    ["2026-11-30T16:30:00.000Z", 1],
    ["2026-11-30T17:30:00.000Z", 0],
    ["2026-12-02T03:00:00.000Z", 0],
    [null, 0],
  ])("%s → %s ngày", (at, days) => expect(daysSinceMarked(DAY, at)).toBe(days));
});

describe("194 AC-9 việc đã được lấy", () => {
  it("gồm mục hôm nay, việc hôm trước và kế hoạch ngày mai", () => {
    const item = (id: number) => ({ kind: "task" as const, id });
    const board: BoardDto = { layout: "grid", stickies: [], signals: [], today: { day: DAY, items: [item(1)], previous: { day: "2026-11-30", items: [item(2)] } }, plan: { day: "2099-01-01", items: [item(3)] } };
    expect(takenRefs(board)).toEqual([item(1), item(2), item(3)]);
  });
});

describe("151a ứng viên từ bảng", () => {
  const task = (id: number, stickyId: number, extra: Partial<TaskDto> = {}): TaskDto => ({ id, stickyId, title: `T${id}`, clientKey: `k${id}`, createdAt: "", doneAt: null, position: id, ...extra });
  const sticky = (id: number, tasks: TaskDto[], extra: Partial<StickyDto> = {}): StickyDto => ({ id, name: `S${id}`, color: 2, parent: null, position: id, spot: null, doneCount: 0, tasks, ...extra });
  const signal: SignalDto = { item: { kind: "task", id: 2 }, important: true, importantAt: "2026-11-20T00:00:00.000Z", due: "2026-12-04", doing: false };
  const board: BoardDto = {
    layout: "grid",
    today: { day: DAY, items: [], previous: null },
    plan: { day: "2099-01-01", items: [] },
    signals: [signal],
    stickies: [sticky(1, [task(1, 1), task(3, 1, { doneAt: "x" })]), sticky(2, [task(2, 2)], { name: null, color: null, parent: { kind: "task", id: 1 } })],
  };

  it("chủ đề của việc con là tên việc gốc, màu của sticky gốc; tín hiệu đi theo việc", () => {
    const [first, , child] = taskCandidates(board, new Map());
    expect(first).toEqual(make(1, { title: "T1", topic: { name: "S1", color: 2 } }));
    expect(child).toEqual({ ref: ref(2), title: "T2", topic: { name: "T1", color: 2 }, done: false, due: "2026-12-04", important: true, importantAt: signal.importantAt, parent: ref(1) });
  });

  it("trạng thái xong tính cả lần tick đang gửi", () => {
    const done = (intents: ReadonlyMap<number, boolean>) => taskCandidates(board, intents).map((c) => c.done);
    expect(done(new Map())).toEqual([false, true, false]);
    expect(done(new Map([[1, true], [3, false]]))).toEqual([true, false, false]);
  });
});
