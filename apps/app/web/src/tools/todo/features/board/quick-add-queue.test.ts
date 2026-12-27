import { describe, expect, it, vi } from "vitest";
import type { BoardDto, TaskDto, WriteResult } from "./api.ts";
import { EMPTY_QUEUE, queueReducer, type QueueAction, type QueueState } from "./quick-add-queue.ts";
import { createQuickAddQueue, reasonOfStatus, type QuickAddIo } from "./quick-add-sender.ts";

const run = (...actions: QueueAction[]): QueueState => actions.reduce(queueReducer, EMPTY_QUEUE);
const add = (clientKey: string): QueueAction => ({ type: "add", clientKey, stickyId: 1, title: clientKey });
const mai: QueueAction = { type: "owner", owner: "mai" };
const statuses = (state: QueueState) => state.items.map((i) => `${i.clientKey}:${i.status}${i.reason ? `:${i.reason}` : ""}`);

describe("queueReducer (145 AC-4, AC-5, AC-6)", () => {
  it("giữ thứ tự ghi; lỗi một dòng không đổi dòng khác", () => {
    const state = run(mai, add("a"), add("b"), { type: "sending", clientKey: "a" }, { type: "failed", clientKey: "a", reason: "server" });
    expect(statuses(state)).toEqual(["a:unsaved:server", "b:queued"]);
  });

  it("thử lại thì xuống cuối hàng; bỏ chỉ áp dụng cho dòng chưa lưu", () => {
    const failed = run(mai, add("a"), add("b"), { type: "failed", clientKey: "a", reason: "offline" });
    expect(statuses(queueReducer(failed, { type: "retry", clientKey: "a" }))).toEqual(["b:queued", "a:queued"]);
    expect(statuses(queueReducer(failed, { type: "discard", clientKey: "a" }))).toEqual(["b:queued"]);
    expect(queueReducer(failed, { type: "discard", clientKey: "b" })).toBe(failed);
  });

  it("mất phiên: mọi dòng đang đợi thành chưa lưu, dòng đã lỗi giữ lý do", () => {
    const state = run(mai, add("a"), add("b"), add("c"), { type: "failed", clientKey: "a", reason: "server" }, { type: "sending", clientKey: "b" }, { type: "session_lost" });
    expect(statuses(state)).toEqual(["a:unsaved:server", "b:unsaved:session", "c:unsaved:session"]);
  });

  it("cùng người thì giữ, đổi người hoặc đăng xuất thì bỏ", () => {
    const state = run(mai, add("a"));
    expect(queueReducer(state, mai)).toBe(state);
    expect(queueReducer(state, { type: "owner", owner: "an" })).toEqual({ owner: "an", items: [] });
    expect(queueReducer(state, { type: "signed_out" })).toEqual(EMPTY_QUEUE);
  });
});

const task = (clientKey: string): TaskDto => ({ id: 1, stickyId: 1, title: clientKey, clientKey, createdAt: "2026-01-01T00:00:00.000Z", doneAt: null, position: 1 });
const boardWith = (...keys: string[]): BoardDto => ({ layout: "grid", today: { day: "2026-12-07", items: [], previous: null }, plan: { day: "2026-12-08", items: [] }, signals: [], stickies: [{ id: 1, name: "s", color: 1, position: 1, parent: null, spot: null, doneCount: 0, tasks: keys.map(task) }] });

function queue(over: Partial<QuickAddIo> = {}) {
  const posted: string[] = [];
  const answers: Array<(r: WriteResult<TaskDto>) => void> = [];
  const io: QuickAddIo = {
    post: (item) => {
      posted.push(item.clientKey);
      return new Promise((resolve) => answers.push(resolve));
    },
    saved: () => Promise.resolve(),
    reread: () => Promise.resolve(boardWith()),
    reload: () => undefined,
    ...over,
  };
  const q = createQuickAddQueue(io);
  q.setOwner("mai");
  return { q, posted, answer: (r: WriteResult<TaskDto>) => answers.shift()!(r) };
}
const settle = () => vi.waitFor(() => undefined).then(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("createQuickAddQueue", () => {
  it("gửi tuần tự: việc sau chỉ đi khi việc trước có câu trả lời", async () => {
    const { q, posted, answer } = queue();
    q.add("a", 1, "a");
    q.add("b", 1, "b");
    expect(posted).toEqual(["a"]);
    answer({ kind: "ok", data: task("a") });
    await settle();
    expect(posted).toEqual(["a", "b"]);
    expect(q.snapshot().items.map((i) => i.clientKey)).toEqual(["b"]);
  });

  it("chưa rõ: bảng đã có khoá thì coi là đã lưu; không có hay không đọc được thì chưa lưu", async () => {
    for (const [board, expected] of [
      [boardWith("a"), []],
      [boardWith(), ["a:unsaved:offline"]],
      [null, ["a:unsaved:maybe_saved"]],
    ] as const) {
      const { q, answer } = queue({ reread: () => Promise.resolve(board) });
      q.add("a", 1, "a");
      answer({ kind: "unclear" });
      await settle();
      expect(statuses(q.snapshot())).toEqual(expected);
    }
  });

  it("đăng xuất khi đang gửi: không gửi dòng còn lại, hàng của người sau chạy ngay", async () => {
    const { q, posted, answer } = queue();
    q.add("a", 1, "a");
    q.add("b", 1, "b");
    q.signOut();
    q.setOwner("an");
    q.add("c", 1, "c");
    expect(posted).toEqual(["a", "c"]);
    answer({ kind: "unclear" });
    await settle();
    expect(posted).toEqual(["a", "c"]);
    expect(statuses(q.snapshot())).toEqual(["c:sending"]);
  });

  it("401: dừng cả hàng, không POST dòng sau", async () => {
    const { q, posted, answer } = queue();
    q.add("a", 1, "a");
    q.add("b", 1, "b");
    answer({ kind: "http", status: 401, code: "unauthenticated" });
    await settle();
    expect(posted).toEqual(["a"]);
    expect(statuses(q.snapshot())).toEqual(["a:unsaved:session", "b:unsaved:session"]);
  });

  it("chưa rõ: bảng có khoá thì vá đúng việc đó trước khi gỡ dòng; luôn tải lại", async () => {
    const calls: string[] = [];
    for (const board of [boardWith("x", "a"), null]) {
      const { q, answer } = queue({
        reread: () => Promise.resolve(board),
        saved: (t) => Promise.resolve(void calls.push(`saved:${t.stickyId}:${t.clientKey}`)),
        reload: () => void calls.push("reload"),
      });
      q.add("a", 1, "a");
      answer({ kind: "unclear" });
      await settle();
    }
    expect(calls).toEqual(["saved:1:a", "reload", "reload"]);
  });

  it("lý do theo mã trả lời", () => {
    expect(reasonOfStatus(401, "unauthenticated")).toBe("session");
    expect(reasonOfStatus(403, "forbidden")).toBe("forbidden");
    expect(reasonOfStatus(403, "password_change_required")).toBe("server");
    expect(reasonOfStatus(404, "sticky_not_found")).toBe("not_found");
    expect(reasonOfStatus(409, "task_limit")).toBe("task_limit");
    expect(reasonOfStatus(409, "task_deleted")).toBe("task_deleted");
    expect(reasonOfStatus(500, "internal")).toBe("server");
    expect(reasonOfStatus(400, "invalid_title")).toBe("server");
  });
});

describe("gửi lại thứ đã bị xoá (146 AC-9, AC-10)", () => {
  it.each([
    [409, "task_deleted"],
    [404, "sticky_not_found"],
  ])("%i %s: giữ dòng với lý do, tải lại bảng", async (status, code) => {
    const reload = vi.fn();
    const { q, answer } = queue({ reload });
    q.add("a", 1, "a");
    answer({ kind: "http", status, code });
    await settle();
    expect(q.snapshot().items).toHaveLength(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("tải lại khi hàng cạn (146 AC-23)", () => {
  const ok = (clientKey: string): WriteResult<TaskDto> => ({ kind: "ok", data: task(clientKey) });
  const fail: WriteResult<TaskDto> = { kind: "http", status: 500, code: "internal" };

  it.each([
    ["mọi dòng lưu được", ["ok", "ok", "ok"], 1],
    ["dòng cuối lỗi", ["ok", "ok", "fail"], 1],
    ["không dòng nào lưu được", ["fail", "fail", "fail"], 0],
  ] as const)("%s", async (_name, answers, reloads) => {
    const reload = vi.fn();
    const { q, answer } = queue({ reload });
    for (const key of ["a", "b", "c"]) q.add(key, 1, key);
    for (const [i, kind] of answers.entries()) {
      expect(reload).not.toHaveBeenCalled();
      answer(kind === "ok" ? ok(["a", "b", "c"][i]!) : fail);
      await settle();
    }
    expect(reload).toHaveBeenCalledTimes(reloads);
  });

  it("thử lại nhiều dòng: gửi lại đúng thứ tự đã nêu", async () => {
    const { q, posted, answer } = queue();
    for (const key of ["a", "b", "c"]) q.add(key, 1, key);
    for (let i = 0; i < 3; i++) {
      answer(fail);
      await settle();
    }
    q.retryAll(["a", "b", "c"]);
    expect(q.snapshot().items.map((i) => `${i.clientKey}:${i.status}`)).toEqual(["a:sending", "b:queued", "c:queued"]);
    for (const key of ["a", "b", "c"]) {
      answer(ok(key));
      await settle();
    }
    expect(posted).toEqual(["a", "b", "c", "a", "b", "c"]);
  });
});
