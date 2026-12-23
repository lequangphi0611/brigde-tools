import { beforeEach, describe, expect, it } from "vitest";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { AddSticky } from "./add-sticky.ts";
import { AddTask } from "./add-task.ts";
import { GetBoard } from "./get-board.ts";
import { SetTaskDone } from "./set-task-done.ts";
import { InMemoryTaskBoardRepository } from "./testing/in-memory-task-board-repository.ts";

const MAI = 1;
const AN = 2;
let now: Date;
let repository: InMemoryTaskBoardRepository;
let runs: number;
let getBoard: GetBoard;
let addSticky: AddSticky;
let addTask: AddTask;
let setDone: SetTaskDone;

let seq = 0;
const key = () => (++seq).toString(16).padStart(32, "0");

beforeEach(() => {
  now = new Date("2026-12-22T01:00:00.000Z");
  repository = new InMemoryTaskBoardRepository();
  runs = 0;
  const unitOfWork: UnitOfWork = { run: (fn) => (runs++, fn()) };
  const clock = { now: () => now };
  getBoard = new GetBoard({ repository, unitOfWork });
  addSticky = new AddSticky({ repository, unitOfWork, clock });
  addTask = new AddTask({ repository, unitOfWork, clock });
  setDone = new SetTaskDone({ repository, unitOfWork, clock });
});

const sticky = (userId: number, name: string, color = 1, clientKey = key()) => addSticky.add(userId, { name, color, clientKey });
function stickyId(userId: number, name: string): number {
  const out = sticky(userId, name);
  if (!out.ok) throw new Error(out.error);
  return out.sticky.id;
}
const task = (userId: number, id: number, title: string, clientKey = key()) => addTask.add(userId, id, { title, clientKey });
function taskId(userId: number, sticky: number, title: string): number {
  const out = task(userId, sticky, title);
  if (!out.ok) throw new Error(out.error);
  return out.task.id;
}

describe("145 AddSticky", () => {
  it("chuẩn hoá tên, ghi createdAt từ Clock, trong UnitOfWork", () => {
    expect(sticky(MAI, "  Việc chung ", 3)).toEqual({ ok: true, sticky: { id: 1, name: "Việc chung", color: 3, createdAt: now.toISOString(), position: 1, deletedAt: null, doneCount: 0, tasks: [] } });
    expect(runs).toBe(1);
  });

  it("từ chối tên, màu, khoá không hợp lệ", () => {
    expect(sticky(MAI, " ")).toEqual({ ok: false, error: "invalid_name" });
    expect(sticky(MAI, "a", 7)).toEqual({ ok: false, error: "invalid_color" });
    expect(sticky(MAI, "a", 1, "xyz")).toEqual({ ok: false, error: "invalid_input" });
    expect(getBoard.get(MAI).stickies).toEqual([]);
  });

  it("trùng tên chỉ trong bảng của một người (AC-10, AC-15)", () => {
    sticky(MAI, "Việc chung");
    expect(sticky(MAI, " việc CHUNG ")).toEqual({ ok: false, error: "sticky_name_taken" });
    expect(sticky(AN, "Việc chung")).toMatchObject({ ok: true });
  });

  it("tối đa 20; gửi lại sticky thứ 20 đã lưu không bị báo đủ hay trùng tên (AC-19)", () => {
    for (let i = 1; i <= 19; i++) stickyId(MAI, `S${i}`);
    const last = key();
    const first = sticky(MAI, "S20", 1, last);
    expect(sticky(MAI, "S20", 1, last)).toEqual(first);
    expect(sticky(MAI, "S21")).toEqual({ ok: false, error: "sticky_limit" });
    expect(getBoard.get(MAI).stickies).toHaveLength(20);
  });

  it("clientKey của người khác không ảnh hưởng", () => {
    const shared = key();
    sticky(MAI, "Của Mai", 1, shared);
    expect(sticky(AN, "Của An", 2, shared)).toMatchObject({ ok: true, sticky: { name: "Của An" } });
  });
});

describe("145 AddTask", () => {
  it("thêm việc vào sticky của mình", () => {
    const s = stickyId(MAI, "S");
    const k = key();
    expect(task(MAI, s, " Họp ", k)).toEqual({ ok: true, task: { id: 1, stickyId: s, title: "Họp", clientKey: k, createdAt: now.toISOString(), doneAt: null, position: 1, deletedAt: null } });
  });

  it("sticky của người khác hay không tồn tại → sticky_not_found, không ghi (AC-15)", () => {
    const s = stickyId(MAI, "S");
    expect(task(AN, s, "Chen vào")).toEqual({ ok: false, error: "sticky_not_found" });
    expect(task(AN, 999, "Chen vào")).toEqual({ ok: false, error: "sticky_not_found" });
    expect(getBoard.get(MAI).stickies[0]!.tasks).toEqual([]);
  });

  it("từ chối tên và khoá không hợp lệ", () => {
    const s = stickyId(MAI, "S");
    expect(task(MAI, s, "a".repeat(201))).toEqual({ ok: false, error: "invalid_title" });
    expect(task(MAI, s, "a\nb")).toEqual({ ok: false, error: "invalid_title" });
    expect(task(MAI, s, "a", "")).toEqual({ ok: false, error: "invalid_input" });
  });

  it("200 việc chưa xong mỗi sticky, việc đã xong không tính; gửi lại việc thứ 200 không bị báo đủ (AC-19)", () => {
    const s = stickyId(MAI, "S");
    const done = taskId(MAI, s, "đã xong");
    setDone.set(MAI, done, true);
    for (let i = 1; i <= 199; i++) taskId(MAI, s, `v${i}`);
    const k = key();
    const last = task(MAI, s, "v200", k);
    expect(task(MAI, s, "v200", k)).toEqual(last);
    expect(task(MAI, s, "v201")).toEqual({ ok: false, error: "task_limit" });
    expect(getBoard.get(MAI).stickies[0]!.tasks).toHaveLength(201);
  });

  it("tên việc được trùng; clientKey của người khác không ảnh hưởng", () => {
    const mine = stickyId(MAI, "S");
    const theirs = stickyId(AN, "S");
    const shared = key();
    task(MAI, mine, "A", shared);
    expect(task(MAI, mine, "A")).toMatchObject({ ok: true, task: { id: 2 } });
    expect(task(AN, theirs, "B", shared)).toMatchObject({ ok: true, task: { title: "B" } });
  });
});

describe("145 SetTaskDone", () => {
  it("AC-18: doneAt là lần đầu báo xong, bỏ tick về null, createdAt không đổi", () => {
    const s = stickyId(MAI, "S");
    const id = taskId(MAI, s, "A");
    const createdAt = "2026-12-22T01:00:00.000Z";
    now = new Date("2026-12-22T03:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T03:00:00.000Z" } });
    now = new Date("2026-12-22T04:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T03:00:00.000Z" } });
    expect(repository.doneWrites).toBe(1);
    expect(setDone.set(MAI, id, false)).toMatchObject({ ok: true, task: { createdAt, doneAt: null } });
    now = new Date("2026-12-22T05:00:00.000Z");
    expect(setDone.set(MAI, id, true)).toMatchObject({ ok: true, task: { createdAt, doneAt: "2026-12-22T05:00:00.000Z" } });
  });

  it("việc của người khác hay không tồn tại → task_not_found, không đổi (AC-15)", () => {
    const id = taskId(MAI, stickyId(MAI, "S"), "A");
    expect(setDone.set(AN, id, true)).toEqual({ ok: false, error: "task_not_found" });
    expect(setDone.set(AN, 999, true)).toEqual({ ok: false, error: "task_not_found" });
    expect(repository.doneWrites).toBe(0);
  });
});

describe("145 GetBoard", () => {
  it("sticky theo thứ tự tạo; việc chưa xong theo thứ tự tạo, đã xong cuối (xong gần nhất trước); chỉ của người gọi", () => {
    const s1 = stickyId(MAI, "Một");
    stickyId(MAI, "Hai");
    stickyId(AN, "Của An");
    const [a, b, c] = ["A", "B", "C"].map((t) => taskId(MAI, s1, t));
    setDone.set(MAI, a!, true);
    now = new Date("2026-12-22T02:00:00.000Z");
    setDone.set(MAI, b!, true);
    const board = getBoard.get(MAI);
    expect(board.stickies.map((s) => s.name)).toEqual(["Một", "Hai"]);
    expect(board.stickies[0]!.tasks.map((t) => t.id)).toEqual([c, b, a]);
    expect(board.stickies[1]!.tasks).toEqual([]);
  });
});

describe("146 GetBoard việc đã xong", () => {
  it("AC-15: mỗi sticky tối đa 20 việc xong gần nhất, doneCount là tổng thật; việc chưa xong đủ cả", () => {
    const s = stickyId(MAI, "S");
    const open = taskId(MAI, s, "chưa xong");
    const done = Array.from({ length: 25 }, (_, i) => {
      const id = taskId(MAI, s, `v${i}`);
      now = new Date(Date.UTC(2026, 11, 22, 2, i));
      setDone.set(MAI, id, true);
      return id;
    });
    const sticky = getBoard.get(MAI).stickies[0]!;
    expect(sticky.doneCount).toBe(25);
    expect(sticky.tasks.map((t) => t.id)).toEqual([open, ...done.slice(5).reverse()]);
  });
});
