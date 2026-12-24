import { describe, expect, it } from "vitest";
import type { TaskDto, WriteResult } from "./api.ts";
import { createTickQueue } from "./tick-sender.ts";

const target = { taskId: 7, stickyId: 1, title: "Việc A" };
const task = (done: boolean): TaskDto => ({ id: 7, stickyId: 1, title: "Việc A", clientKey: "k", createdAt: "2026-01-01T00:00:00.000Z", doneAt: done ? "2026-01-01T01:00:00.000Z" : null, position: 1 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function ticks() {
  const sent: boolean[] = [];
  const answers: Array<(r: WriteResult<TaskDto>) => void> = [];
  const gone: number[] = [];
  const refused: string[] = [];
  const q = createTickQueue({
    put: (_id, done) => {
      sent.push(done);
      return new Promise((resolve) => answers.push(resolve));
    },
    saved: () => Promise.resolve(),
    gone: (taskId) => Promise.resolve(void gone.push(taskId)),
    refused: (title) => void refused.push(title),
    settled: () => undefined,
  });
  return { q, sent, gone, refused, answer: (r: WriteResult<TaskDto>) => answers.shift()!(r) };
}

describe("createTickQueue (145 AC-12)", () => {
  it("một PUT đang chạy, lần bấm cuối được gửi sau", async () => {
    const { q, sent, answer } = ticks();
    q.set(target, true);
    q.set(target, false);
    expect(sent).toEqual([true]);
    expect(q.snapshot().intents.get(7)).toBe(false);
    answer({ kind: "ok", data: task(true) });
    await settle();
    expect(sent).toEqual([true, false]);
    answer({ kind: "ok", data: task(false) });
    await settle();
    expect(q.snapshot().intents.size).toBe(0);
  });

  it("lỗi thì bỏ ý định, nêu tên việc; lần thành công kế tiếp xoá câu lỗi", async () => {
    const { q, answer } = ticks();
    q.set(target, true);
    answer({ kind: "http", status: 500, code: "internal" });
    await settle();
    expect(q.snapshot().intents.size).toBe(0);
    expect(q.snapshot().errors.get(1)).toEqual({ taskId: 7, title: "Việc A", done: true, origin: "toggle" });
    q.set({ ...target, taskId: 8 }, true);
    answer({ kind: "ok", data: task(true) });
    await settle();
    expect(q.snapshot().errors.size).toBe(0);
  });

  it("lần đầu lỗi nhưng người dùng đã đổi ý: gửi ý mới, không báo lỗi", async () => {
    const { q, sent, answer } = ticks();
    q.set(target, true);
    q.set(target, false);
    answer({ kind: "http", status: 500, code: "internal" });
    await settle();
    expect(sent).toEqual([true, false]);
    expect(q.snapshot().errors.size).toBe(0);
    answer({ kind: "ok", data: task(false) });
    await settle();
    expect(q.snapshot().intents.size).toBe(0);
  });

  it("reset khi PUT đang chạy: câu trả lời muộn bị bỏ, không gửi tiếp", async () => {
    const { q, sent, answer } = ticks();
    q.set(target, true);
    q.set(target, false);
    q.reset();
    answer({ kind: "http", status: 500, code: "internal" });
    await settle();
    expect(sent).toEqual([true]);
    expect(q.snapshot().intents.size).toBe(0);
    expect(q.snapshot().errors.size).toBe(0);
  });

  it("việc đã bị xoá (404): báo việc không còn, không có câu \"Hãy tick lại\" và không gửi tiếp (146 AC-14)", async () => {
    const { q, sent, gone, answer } = ticks();
    q.set(target, true);
    q.set(target, false);
    answer({ kind: "http", status: 404, code: "task_not_found" });
    await settle();
    expect(sent).toEqual([true]);
    expect(gone).toEqual([7]);
    expect(q.snapshot().intents.size).toBe(0);
    expect(q.snapshot().errors.size).toBe(0);
  });

  it("404 dọn câu lỗi tick của chính việc đó, không dọn lỗi của việc khác", async () => {
    const { q, answer } = ticks();
    q.set(target, true);
    answer({ kind: "http", status: 500, code: "internal" });
    await settle();
    q.set({ ...target, taskId: 8 }, true);
    answer({ kind: "http", status: 404, code: "task_not_found" });
    await settle();
    expect(q.snapshot().errors.get(1)?.taskId).toBe(7);
    q.set(target, true);
    answer({ kind: "http", status: 404, code: "task_not_found" });
    await settle();
    expect(q.snapshot().errors.size).toBe(0);
  });

  it("forget: việc đã xoá thì câu lỗi tick của nó mất, lỗi của việc khác còn", async () => {
    const { q, answer } = ticks();
    q.set(target, true);
    answer({ kind: "http", status: 500, code: "internal" });
    await settle();
    q.forget(8);
    expect(q.snapshot().errors.size).toBe(1);
    q.forget(7);
    expect(q.snapshot().errors.size).toBe(0);
  });

  it("nhớ thứ tự tick khi còn lần gửi chưa xong: tick lại thì lên cuối, bỏ tick thì ra, xong hết thì quên", async () => {
    const { q, answer } = ticks();
    const other = { ...target, taskId: 8 };
    q.set(target, true);
    q.set(other, true);
    q.set(target, false);
    expect(q.snapshot().recent).toEqual([8]);
    q.set(target, true);
    expect(q.snapshot().recent).toEqual([8, 7]);
    answer({ kind: "ok", data: task(true) });
    await settle();
    expect(q.snapshot().recent).toEqual([8, 7]);
    answer({ kind: "ok", data: task(true) });
    await settle();
    expect(q.snapshot().recent).toEqual([]);
  });
});

describe("tick bị server từ chối vì còn việc con (157 AC-5)", () => {
  it("không dùng câu \"Hãy tick lại\", báo riêng và bỏ ý định", async () => {
    const { q, refused, answer } = ticks();
    q.set(target, true);
    answer({ kind: "http", status: 409, code: "subtasks_open" });
    await settle();
    expect(refused).toEqual(["Việc A"]);
    expect(q.snapshot().errors.size).toBe(0);
    expect(q.snapshot().intents.size).toBe(0);
  });
});
