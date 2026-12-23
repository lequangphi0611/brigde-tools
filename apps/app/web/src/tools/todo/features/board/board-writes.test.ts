import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifySignOut } from "../../../../shared/api/session-signals.ts";
import { todoBoardQueryKey, type BoardDto, type StickyDto, type TaskDto } from "./api.ts";
import { bindBoardClient, dockStore, quickAddQueue, switchOwner } from "./board-stores.ts";
import { editSticky, renameTask } from "./board-writes.ts";

const task = (id: number, title = `t${id}`, doneAt: string | null = null): TaskDto => ({ id, stickyId: 1, title, clientKey: `k${id}`, createdAt: "2026-01-01T00:00:00.000Z", doneAt, position: id });
const sticky = (id: number, name: string, tasks: TaskDto[] = []): StickyDto => ({ id, name, color: 1, position: id, doneCount: 0, tasks });
const loaded = (...stickies: StickyDto[]) => ({ kind: "ok" as const, data: { stickies } });

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  readonly answer: (status: number, body: unknown) => void;
  readonly drop: () => void;
}

function network(): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      calls.push({
        method: init?.method ?? "GET",
        url,
        body: init?.body === undefined ? undefined : JSON.parse(init.body as string),
        answer: (status, body) => resolve(new Response(JSON.stringify(body), { status })),
        drop: () => reject(new TypeError("offline")),
      });
    }),
  );
  return calls;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(...stickies: StickyDto[]) {
  const calls = network();
  const client = new QueryClient();
  client.setQueryData(todoBoardQueryKey, loaded(...stickies));
  bindBoardClient(client);
  switchOwner("mai");
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const cached = (): BoardDto | undefined => client.getQueryData<ReturnType<typeof loaded>>(todoBoardQueryKey)?.data;
  return { calls, client, invalidate, cached };
}

beforeEach(() => vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined }));
afterEach(() => {
  notifySignOut();
  vi.unstubAllGlobals();
});

describe("renameTask (146 AC-1, AC-2, AC-14)", () => {
  it("không vá gì trước câu trả lời; xong thì chỉ vá tên và tải lại", async () => {
    const { calls, invalidate, cached } = setup(sticky(1, "s", [task(1, "Cũ", "2026-01-02T00:00:00.000Z")]));
    const result = renameTask(1, "Mới");
    expect(calls[0]).toMatchObject({ method: "PATCH", url: "/api/todo/tasks/1", body: { title: "Mới" } });
    expect(cached()!.stickies[0]!.tasks[0]!.title).toBe("Cũ");
    calls[0]!.answer(200, task(1, "Mới"));
    expect(await result).toBe("saved");
    expect(cached()!.stickies[0]!.tasks[0]).toMatchObject({ title: "Mới", doneAt: "2026-01-02T00:00:00.000Z" });
    expect(invalidate).toHaveBeenCalled();
  });

  it("server lỗi hoặc mất mạng: báo lỗi, tải lại bảng", async () => {
    const { calls, invalidate } = setup(sticky(1, "s", [task(1)]));
    const failed = renameTask(1, "Mới");
    calls[0]!.answer(500, { error: "internal" });
    expect(await failed).toBe("failed");
    const lost = renameTask(1, "Mới");
    calls[1]!.drop();
    expect(await lost).toBe("failed");
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("việc đã bị xoá ở nơi khác: bỏ dòng và báo việc không còn", async () => {
    const { calls, cached } = setup(sticky(1, "s", [task(1), task(2)]));
    const result = renameTask(1, "Mới");
    calls[0]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe("gone");
    expect(cached()!.stickies[0]!.tasks.map((t) => t.id)).toEqual([2]);
    expect(dockStore.snapshot().boardError).toBe("Việc này không còn trên bảng.");
  });

  it("đăng xuất rồi cùng người vào lại trong lúc gửi: bỏ kết quả", async () => {
    const { calls, invalidate } = setup(sticky(1, "s", [task(1)]));
    const result = renameTask(1, "Mới");
    notifySignOut();
    switchOwner("mai");
    calls[0]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe("dropped");
    expect(invalidate).not.toHaveBeenCalled();
    expect(dockStore.snapshot().boardError).toBeNull();
    expect(quickAddQueue.snapshot().owner).toBe("mai");
  });
});

describe("editSticky (146 AC-3, AC-4)", () => {
  it("chỉ vá tên và màu, giữ danh sách việc đang có", async () => {
    const { calls, cached } = setup(sticky(1, "Cũ", [task(1)]));
    const result = editSticky(1, { name: "Mới", color: 3 });
    expect(calls[0]).toMatchObject({ method: "PATCH", url: "/api/todo/stickies/1" });
    calls[0]!.answer(200, { ...sticky(1, "Mới"), color: 3, tasks: [] });
    await settle();
    expect(await result).toEqual({ kind: "saved" });
    expect(cached()!.stickies[0]).toMatchObject({ name: "Mới", color: 3, tasks: [{ id: 1 }] });
  });

  it("trùng tên trả mã lỗi để form nói rõ", async () => {
    const { calls } = setup(sticky(1, "Cũ"));
    const result = editSticky(1, { name: "Trùng", color: 1 });
    calls[0]!.answer(409, { error: "sticky_name_taken" });
    expect(await result).toEqual({ kind: "failed", code: "sticky_name_taken" });
  });
});
