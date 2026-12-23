import { describe, expect, it } from "vitest";
import type { TaskDto, WriteResult } from "./api.ts";
import { createTickQueue } from "./tick-sender.ts";

const target = { taskId: 7, stickyId: 1, title: "Việc A" };
const task = (done: boolean): TaskDto => ({ id: 7, title: "Việc A", clientKey: "k", createdAt: "2026-01-01T00:00:00.000Z", doneAt: done ? "2026-01-01T01:00:00.000Z" : null });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function ticks() {
  const sent: boolean[] = [];
  const answers: Array<(r: WriteResult<TaskDto>) => void> = [];
  const q = createTickQueue({
    put: (_id, done) => {
      sent.push(done);
      return new Promise((resolve) => answers.push(resolve));
    },
    saved: () => Promise.resolve(),
    settled: () => undefined,
  });
  return { q, sent, answer: (r: WriteResult<TaskDto>) => answers.shift()!(r) };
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
    expect(q.snapshot().errors.get(1)).toBe("Việc A");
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
});
