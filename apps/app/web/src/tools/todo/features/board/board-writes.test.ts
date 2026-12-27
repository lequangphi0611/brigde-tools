import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifySignOut } from "../../../../shared/api/session-signals.ts";
import { todoBoardQueryKey, type BoardDto, type StickyDto, type TaskDto } from "./api.ts";
import { arrangeStore, bindBoardClient, dockStore, quickAddQueue, switchOwner, tickQueue } from "./board-stores.ts";
import { arrangeFromGrid, createSticky, moveSticky, restoreLayout, switchLayout, chooseForToday, deleteSticky, deleteTask, editSticky, finishRoot, moveTask, openChild, placeTodayItem, renameTask, reorderSticky, reorderTask, showRoot, tickTask, undoDelete, chooseImportant, chooseDoing, saveDue } from "./board-writes.ts";

const task = (id: number, title = `t${id}`, doneAt: string | null = null): TaskDto => ({ id, stickyId: 1, title, clientKey: `k${id}`, createdAt: "2026-01-01T00:00:00.000Z", doneAt, position: id });
const sticky = (id: number, name: string, tasks: TaskDto[] = []): StickyDto => ({ id, name, color: 1, position: id, parent: null, spot: null, doneCount: 0, tasks });
const TODAY = { day: "2026-12-07", items: [], previous: null };
const PLAN = { day: "2026-12-08", items: [] };
const boardOf = (...stickies: StickyDto[]): BoardDto => ({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies });
const loaded = (...stickies: StickyDto[]) => ({ kind: "ok" as const, data: boardOf(...stickies) });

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

describe("sửa thứ đã bị xoá (146 AC-29)", () => {
  it("đổi tên gặp 404 thì bỏ cả câu lỗi tick của việc đó", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    tickQueue.set({ taskId: 1, stickyId: 1, title: "A" }, true);
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    expect(tickQueue.snapshot().errors.size).toBe(1);
    const result = renameTask(1, "Mới");
    calls[1]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe("gone");
    expect(tickQueue.snapshot().errors.size).toBe(0);
  });

  it("sửa sticky gặp 404: gỡ sticky khỏi bảng, báo sticky không còn", async () => {
    const { calls, cached } = setup(sticky(1, "s"), sticky(2, "t"));
    const result = editSticky(1, { name: "Mới", color: 1 });
    calls[0]!.answer(404, { error: "sticky_not_found" });
    expect(await result).toEqual({ kind: "gone" });
    expect(cached()!.stickies.map((x) => x.id)).toEqual([2]);
    expect(dockStore.snapshot().boardError).toBe("Sticky này không còn trên bảng.");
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

const titles = (board: BoardDto | undefined) => board!.stickies.flatMap((s) => s.tasks.map((t) => t.title));
const items = () => dockStore.snapshot().undo;

describe("xoá (146 AC-5, AC-7)", () => {
  it("dòng chỉ biến mất khi server đã xoá, rồi vào ngăn hoàn tác", async () => {
    const { calls, cached } = setup(sticky(1, "s", [task(1, "A"), task(2, "B")]));
    const result = deleteTask({ taskId: 1, title: "A" });
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/tasks/1/deleted", body: { deleted: true } });
    expect(titles(cached())).toEqual(["A", "B"]);
    calls[0]!.answer(200, { ok: true });
    expect(await result).toBe(true);
    expect(titles(cached())).toEqual(["B"]);
    expect(items()).toEqual([{ kind: "task", id: 1, title: "A" }]);
  });

  it("bấm hai lần trong lúc gửi chỉ một request", async () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    const first = deleteTask({ taskId: 1, title: "A" });
    expect(await deleteTask({ taskId: 1, title: "A" })).toBe(false);
    expect(calls).toHaveLength(1);
    calls[0]!.answer(200, { ok: true });
    await first;
  });

  it("server lỗi: còn nguyên, có câu lỗi, không có mục hoàn tác", async () => {
    const { calls, cached } = setup(sticky(1, "s", [task(1, "A")]));
    const one = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.answer(500, { error: "internal" });
    expect(await one).toBe(false);
    expect(dockStore.snapshot().boardError).toBe("Chưa xoá được “A”. Hãy thử lại.");
    const two = deleteSticky({ stickyId: 1, name: "s", openCount: 1 });
    calls[1]!.answer(500, { error: "internal" });
    expect(await two).toBe(false);
    expect(dockStore.snapshot().boardError).toBe("Chưa xoá được sticky “s”. Hãy thử lại.");
    expect(titles(cached())).toEqual(["A"]);
    expect(items()).toEqual([]);
  });

  it.each([
    ["việc không còn trên bảng đọc lại: coi là đã xoá", [sticky(1, "s")], true],
    ["việc còn: báo lỗi", [sticky(1, "s", [task(1, "A")])], false],
  ])("mất câu trả lời, %s", async (_label, reread, removed) => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const result = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, boardOf(...reread));
    expect(await result).toBe(removed);
    expect(items()).toHaveLength(removed ? 1 : 0);
  });

  it("mất câu trả lời và không đọc được bảng: báo lỗi", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const result = deleteSticky({ stickyId: 1, name: "s", openCount: 1 });
    calls[0]!.drop();
    await settle();
    calls[1]!.drop();
    expect(await result).toBe(false);
    expect(items()).toEqual([]);
  });

  it("đổi người lúc đang vá cache: mục hoàn tác của người cũ không sang người mới", async () => {
    const { calls, client } = setup(sticky(1, "s", [task(1, "A")]));
    vi.spyOn(client, "cancelQueries").mockImplementationOnce(async () => {
      notifySignOut();
      switchOwner("an");
    });
    const result = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.answer(200, { ok: true });
    expect(await result).toBe(false);
    expect(dockStore.snapshot().undo).toEqual([]);
  });

  it("việc đã bị xoá ở nơi khác: bỏ dòng, báo, không có mục hoàn tác", async () => {
    const { calls, cached } = setup(sticky(1, "s", [task(1, "A")]));
    const result = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe(true);
    expect(titles(cached())).toEqual([]);
    expect(items()).toEqual([]);
    expect(dockStore.snapshot().boardError).toBe("Việc này không còn trên bảng.");
  });
});

describe("hoàn tác (146 AC-5, AC-7)", () => {
  it("lùi mục mới nhất trước; xong thì bỏ mục, xin focus, tải lại", async () => {
    const { calls, invalidate } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "task", id: 1, title: "A" });
    dockStore.deleted({ kind: "sticky", id: 7, name: "S", openCount: 0 });
    const result = undoDelete();
    void undoDelete();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/stickies/7/deleted", body: { deleted: false } });
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(items()).toEqual([{ kind: "task", id: 1, title: "A" }]);
    expect(dockStore.snapshot().focus).toEqual({ kind: "sticky", id: 7 });
    expect(dockStore.snapshot().notice).toMatchObject({ kind: "restored", text: "Đã lấy lại sticky “S”." });
    expect(invalidate).toHaveBeenCalled();
  });

  it.each([
    [409, "sticky_name_taken", "Đã có sticky “S”. Đổi tên sticky đó rồi hoàn tác lại."],
    [409, "sticky_limit", "Đã đủ 20 sticky. Xoá bớt một sticky rồi hoàn tác lại."],
    [409, "sticky_deleted", "Sticky chứa việc này đã bị xoá nên chưa lấy lại được việc."],
    [500, "internal", "Chưa hoàn tác được. Hãy thử lại."],
  ])("%i %s: mục ở lại với câu lỗi", async (status, code, message) => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "sticky", id: 7, name: "S", openCount: 0 });
    const result = undoDelete();
    calls[0]!.answer(status, { error: code });
    await result;
    expect(items()).toHaveLength(1);
    expect(dockStore.snapshot().undoError).toBe(message);
    expect(dockStore.snapshot().notice).toBeNull();
  });

  it("mất câu trả lời nhưng đọc lại thấy việc: coi là xong", async () => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "task", id: 1, title: "A" });
    const result = undoDelete();
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, boardOf(sticky(1, "s", [task(1, "A")])));
    await result;
    expect(items()).toEqual([]);
    expect(dockStore.snapshot().notice?.text).toBe("Đã lấy lại “A”.");
  });

  it("đăng xuất thì mất ngăn hoàn tác", () => {
    setup(sticky(1, "s"));
    dockStore.deleted({ kind: "task", id: 1, title: "A" });
    switchOwner("mai");
    expect(items()).toHaveLength(1);
    notifySignOut();
    expect(items()).toEqual([]);
  });
});

describe("tick và xoá trong cùng tab (146 AC-7, AC-14)", () => {
  const target = { taskId: 1, stickyId: 1, title: "A" };

  it("tick 404 của việc chính tab này đang xoá thì không báo việc không còn", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    tickQueue.set(target, true);
    const removed = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.answer(404, { error: "task_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBeNull();
    calls[1]!.answer(200, { ok: true });
    await removed;
    expect(dockStore.snapshot().boardError).toBeNull();
  });

  it("tick 404 sau khi tab này xoá sticky chứa việc cũng không báo", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const removed = deleteSticky({ stickyId: 1, name: "s", openCount: 1 });
    calls[0]!.answer(200, { ok: true });
    await removed;
    tickQueue.set(target, true);
    calls[1]!.answer(404, { error: "task_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBeNull();
  });

  it("xoá không thành hoặc đã hoàn tác thì tick 404 sau đó vẫn báo", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const failed = deleteTask({ taskId: 1, title: "A" });
    calls[0]!.answer(500, { error: "internal" });
    await failed;
    const removed = deleteTask({ taskId: 1, title: "A" });
    calls[1]!.answer(200, { ok: true });
    await removed;
    const undone = undoDelete();
    calls[2]!.answer(200, { ok: true });
    await undone;
    tickQueue.set(target, true);
    calls[3]!.answer(404, { error: "task_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBe("Việc này không còn trên bảng.");
  });

  it("xoá xong một việc thì câu lỗi tick của nó mất", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    tickQueue.set(target, true);
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    const removed = deleteTask({ taskId: 1, title: "A" });
    calls[1]!.answer(200, { ok: true });
    await removed;
    expect(tickQueue.snapshot().errors.size).toBe(0);
  });
});

describe("hoàn tác khi ngăn xếp đổi giữa chừng", () => {
  it("lỗi của mục không còn ở cuối thì không gán cho mục khác", async () => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "sticky", id: 7, name: "S", openCount: 0 });
    const result = undoDelete();
    dockStore.deleted({ kind: "task", id: 1, title: "A" });
    calls[0]!.answer(409, { error: "sticky_limit" });
    await result;
    expect(dockStore.snapshot().undoError).toBeNull();
    expect(items()).toHaveLength(2);
  });

  it("đăng xuất trong lúc hoàn tác: người vào sau bấm được ngay", async () => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "task", id: 1, title: "A" });
    const old = undoDelete();
    notifySignOut();
    switchOwner("an");
    dockStore.deleted({ kind: "task", id: 2, title: "B" });
    const next = undoDelete();
    expect(calls).toHaveLength(2);
    calls[0]!.answer(200, { ok: true });
    await old;
    // Lượt cũ về muộn không được mở khoá cho lượt đang chạy của người sau.
    void undoDelete();
    expect(calls).toHaveLength(2);
    calls[1]!.answer(200, { ok: true });
    await next;
    expect(items()).toEqual([]);
  });
});

describe("sắp xếp và chuyển việc (146 AC-18, AC-20)", () => {
  const three = () => sticky(1, "s", [task(1, "A"), task(2, "B"), task(3, "C")]);
  const down = { taskId: 1, stickyId: 1, beforeId: 3 };
  const run = () => reorderTask(down, "A: vị trí 2 trên 3");

  it("lệnh đang gửi giữ ở store, chưa vào cache; xong thì vá cache và tải lại", async () => {
    const { calls, cached, invalidate } = setup(three());
    const result = run();
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/tasks/1/place", body: { stickyId: 1, beforeId: 3 } });
    expect(arrangeStore.get()).toMatchObject({ pending: { kind: "task", taskId: 1 }, announcement: "A: vị trí 2 trên 3" });
    expect(titles(cached())).toEqual(["A", "B", "C"]);
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(arrangeStore.get().pending).toBeNull();
    expect(titles(cached())).toEqual(["B", "A", "C"]);
    expect(invalidate).toHaveBeenCalled();
  });

  it("đang gửi thì bỏ qua lệnh thêm", async () => {
    const { calls } = setup(three());
    const first = run();
    await run();
    expect(await moveTask({ taskId: 2, stickyId: 2, title: "B", stickyName: "t" })).toBe(false);
    expect(calls).toHaveLength(1);
    calls[0]!.answer(200, { ok: true });
    await first;
  });

  it.each([
    [500, "internal", "Chưa đổi được thứ tự. Hãy thử lại."],
    [409, "place_changed", "Bảng vừa đổi ở nơi khác. Hãy thử lại."],
    [404, "sticky_not_found", "Bảng vừa đổi ở nơi khác. Hãy thử lại."],
    [404, "task_not_found", "Việc này không còn trên bảng."],
  ])("%i %s: giữ thứ tự cũ, có câu lỗi, bỏ câu đọc vị trí", async (status, code, message) => {
    const { calls, cached } = setup(three());
    const result = run();
    calls[0]!.answer(status, { error: code });
    // `true` = việc không còn trên bảng: dòng mất, sticky phải đưa focus đi.
    expect(await result).toBe(code === "task_not_found");
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
    if (code !== "task_not_found") expect(titles(cached())).toEqual(["A", "B", "C"]);
  });

  it.each([
    ["server đã đổi: hiện thứ tự server, không báo lỗi", [task(2, "B"), { ...task(1, "A"), position: 3 }, { ...task(3, "C"), position: 4 }], ["B", "A", "C"], null],
    ["server chưa đổi: báo lỗi", null, ["A", "B", "C"], "Chưa đổi được thứ tự. Hãy thử lại."],
  ])("mất câu trả lời, %s", async (_label, after, shown, error) => {
    const { calls, cached } = setup(three());
    const result = run();
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, boardOf(after === null ? three() : sticky(1, "s", after)));
    await result;
    expect(titles(cached())).toEqual(shown);
    expect(dockStore.snapshot().boardError).toBe(error);
    expect(calls).toHaveLength(2);
  });

  it("chuyển việc đã bị xoá ở nơi khác: việc rời sticky, báo không còn, không báo đã chuyển", async () => {
    const { calls, cached } = setup(three(), sticky(2, "t"));
    const result = moveTask({ taskId: 1, stickyId: 2, title: "A", stickyName: "t" });
    calls[0]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe(true);
    expect(titles(cached())).toEqual(["B", "C"]);
    expect(dockStore.snapshot()).toMatchObject({ boardError: "Việc này không còn trên bảng.", notice: null });
  });

  it("mất câu trả lời mà đọc lại thấy đã đúng chỗ: chỉ dời việc đó, không ghi đè cả bảng bằng ảnh vừa đọc", async () => {
    const { calls, client, cached } = setup(three());
    const result = run();
    calls[0]!.drop();
    await settle();
    // Lượt đọc lại chụp trước khi "D" được ghi vào cache.
    client.setQueryData(todoBoardQueryKey, loaded(sticky(1, "s", [task(1, "A"), task(2, "B"), task(3, "C"), task(4, "D")])));
    calls[1]!.answer(200, boardOf(sticky(1, "s", [task(2, "B"), { ...task(1, "A"), position: 3 }, { ...task(3, "C"), position: 4 }])));
    await result;
    expect(titles(cached())).toEqual(["B", "A", "C", "D"]);
  });

  it("đổi người lúc đang vá cache: không ghi tên việc người cũ sang người mới", async () => {
    const { calls, client } = setup(three(), sticky(2, "t"));
    vi.spyOn(client, "cancelQueries").mockImplementationOnce(async () => {
      notifySignOut();
      switchOwner("an");
    });
    const result = moveTask({ taskId: 1, stickyId: 2, title: "A", stickyName: "t" });
    calls[0]!.answer(200, { ok: true });
    expect(await result).toBe(false);
    expect(dockStore.snapshot().notice).toBeNull();
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
  });

  it("chuyển xong thì báo; đích đủ 200 hay lỗi khác thì nói rõ, việc ở nguyên", async () => {
    const { calls, cached } = setup(three(), sticky(2, "t"));
    const move = () => moveTask({ taskId: 1, stickyId: 2, title: "A", stickyName: "t" });
    for (const [status, code, message] of [
      [409, "task_limit", "“t” đã đủ 200 việc chưa xong."],
      [500, "internal", "Chưa chuyển được “A”. Hãy thử lại."],
    ] as const) {
      const failed = move();
      calls.at(-1)!.answer(status, { error: code });
      expect(await failed).toBe(false);
      expect(dockStore.snapshot().boardError).toBe(message);
    }
    expect(cached()!.stickies[1]!.tasks).toEqual([]);
    const done = move();
    calls.at(-1)!.answer(200, { ok: true });
    expect(await done).toBe(true);
    expect(cached()!.stickies[1]!.tasks.map((x) => x.title)).toEqual(["A"]);
    expect(dockStore.snapshot()).toMatchObject({ boardError: null, notice: { kind: "moved", text: "Đã chuyển “A” sang “t”." } });
  });

  it("đăng xuất trong lúc gửi: bỏ kết quả, người sau gửi được ngay", async () => {
    const { calls } = setup(three());
    const old = run();
    notifySignOut();
    switchOwner("an");
    expect(arrangeStore.get().pending).toBeNull();
    const next = run();
    calls[0]!.answer(200, { ok: true });
    await old;
    expect(arrangeStore.get().pending).not.toBeNull();
    calls[1]!.answer(200, { ok: true });
    await next;
  });
});


describe("đổi thứ tự sticky (146 AC-19, AC-20)", () => {
  const three = () => [sticky(1, "S"), sticky(2, "T"), sticky(3, "U")];
  const names = (board: BoardDto | undefined) => board!.stickies.map((s) => s.name);
  const up = () => reorderSticky({ stickyId: 3, beforeId: 2 }, "U: vị trí 2 trên 3");

  it("chờ server mới vá cache; đang gửi thì bỏ qua lệnh khác", async () => {
    const { calls, cached } = setup(...three());
    const first = up();
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/stickies/3/place", body: { beforeId: 2 } });
    expect(arrangeStore.get()).toMatchObject({ pending: { kind: "sticky", stickyId: 3 }, announcement: "U: vị trí 2 trên 3" });
    await up();
    expect(calls).toHaveLength(1);
    expect(names(cached())).toEqual(["S", "T", "U"]);
    calls[0]!.answer(200, { ok: true });
    await first;
    expect(names(cached())).toEqual(["S", "U", "T"]);
    expect(arrangeStore.get().pending).toBeNull();
  });

  it.each([
    [500, "internal", "Chưa đổi được thứ tự. Hãy thử lại.", ["S", "T", "U"]],
    [409, "place_changed", "Bảng vừa đổi ở nơi khác. Hãy thử lại.", ["S", "T", "U"]],
    [404, "sticky_not_found", "Sticky này không còn trên bảng.", ["S", "T"]],
  ])("%i %s", async (status, code, message, shown) => {
    const { calls, cached } = setup(...three());
    const result = up();
    calls[0]!.answer(status, { error: code });
    await result;
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(names(cached())).toEqual(shown);
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
  });

  it("mất câu trả lời nhưng server đã đổi: lấy thứ tự của server, không dời thêm", async () => {
    const { calls, cached } = setup(...three());
    const result = up();
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, boardOf(sticky(1, "S"), { ...sticky(3, "U"), position: 2 }, { ...sticky(2, "T"), position: 3 }));
    await result;
    expect(names(cached())).toEqual(["S", "U", "T"]);
    expect(dockStore.snapshot().boardError).toBeNull();
  });
});

describe("lệnh Hôm nay (147 AC-9, AC-12, AC-13)", () => {
  const DAY = TODAY.day;
  const refs = (...ids: number[]) => ids.map((id) => ({ kind: "task" as const, id }));
  const two = () => sticky(1, "s", [task(1, "A"), task(2, "B")]);
  const withToday = (day: string, ...ids: number[]): BoardDto => ({ layout: "grid", stickies: [two()], today: { day, items: refs(...ids), previous: null }, plan: PLAN, signals: [] });
  function start(...ids: number[]) {
    const context = setup(two());
    context.client.setQueryData(todoBoardQueryKey, { kind: "ok" as const, data: withToday(DAY, ...ids) });
    const items = () => context.cached()!.today.items.map((i) => i.id);
    return { ...context, items };
  }

  it("đưa vào: gửi ngày đang hiện; xong mới vá cache rồi tải lại", async () => {
    const { calls, items, invalidate } = start(1);
    const result = chooseForToday({ day: DAY, taskId: 2, chosen: true }, "Đã đưa");
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/today/item", body: { day: DAY, item: { kind: "task", id: 2 }, chosen: true } });
    expect(arrangeStore.get()).toEqual({ pending: { kind: "today-item", day: DAY, taskId: 2, chosen: true }, announcement: "Đã đưa" });
    expect(items()).toEqual([1]);
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(items()).toEqual([1, 2]);
    expect(arrangeStore.get().pending).toBeNull();
    expect(invalidate).toHaveBeenCalled();
  });

  it("đổi chỗ: gửi mốc before; xong thì vá cache", async () => {
    const { calls, items } = start(1, 2);
    const result = placeTodayItem({ day: DAY, taskId: 2, beforeId: 1 }, "B: vị trí 1 trên 2");
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/today/place", body: { day: DAY, item: { kind: "task", id: 2 }, before: { kind: "task", id: 1 } } });
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(items()).toEqual([2, 1]);
  });

  it("đang gửi một lệnh sắp xếp thì bỏ qua", async () => {
    const { calls } = start(1);
    const first = chooseForToday({ day: DAY, taskId: 2, chosen: true });
    await chooseForToday({ day: DAY, taskId: 1, chosen: false });
    await placeTodayItem({ day: DAY, taskId: 1, beforeId: null }, "");
    await reorderTask({ taskId: 1, stickyId: 1, beforeId: null }, "");
    expect(calls).toHaveLength(1);
    calls[0]!.answer(200, { ok: true });
    await first;
  });

  it.each([
    [500, "internal", "Chưa cập nhật được Hôm nay. Hãy thử lại."],
    [409, "day_changed", "Đã sang ngày mới. Hãy chọn lại."],
    [409, "today_limit", "Hôm nay đã có 20 việc. Bỏ bớt rồi thêm."],
    [409, "place_changed", "Bảng vừa đổi ở nơi khác. Hãy thử lại."],
    [404, "today_item_not_found", "Bảng vừa đổi ở nơi khác. Hãy thử lại."],
  ])("%i %s: cache giữ nguyên, có câu lỗi, tải lại bảng", async (status, code, message) => {
    const { calls, items, invalidate } = start(1);
    const result = chooseForToday({ day: DAY, taskId: 2, chosen: true }, "Đã đưa");
    calls[0]!.answer(status, { error: code });
    await result;
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
    expect(items()).toEqual([1]);
    expect(invalidate).toHaveBeenCalled();
  });

  it("việc đã bị xoá ở nơi khác: gỡ khỏi bảng và báo việc không còn", async () => {
    const { calls, cached } = start();
    const result = chooseForToday({ day: DAY, taskId: 2, chosen: true });
    calls[0]!.answer(404, { error: "task_not_found" });
    await result;
    expect(dockStore.snapshot().boardError).toBe("Việc này không còn trên bảng.");
    expect(cached()!.stickies[0]!.tasks.map((t) => t.id)).toEqual([1]);
  });

  it.each([
    ["đã ghi: hiện luôn, không báo lỗi", withToday(DAY, 1, 2), [1, 2], null],
    ["chưa ghi: báo lỗi", withToday(DAY, 1), [1], "Chưa cập nhật được Hôm nay. Hãy thử lại."],
    ["đã sang ngày khác: báo ngày mới", { ...withToday("2026-12-09"), plan: { day: "2026-12-10", items: [] } }, [1], "Đã sang ngày mới. Hãy chọn lại."],
  ])("mất câu trả lời, đọc lại thấy %s", async (_label, reread, shown, error) => {
    const { calls, items } = start(1);
    const result = chooseForToday({ day: DAY, taskId: 2, chosen: true });
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, reread);
    await result;
    expect(dockStore.snapshot().boardError).toBe(error);
    expect(items()).toEqual(shown);
  });
});

describe("lệnh Kế hoạch ngày mai (194 AC-11, AC-13)", () => {
  const DAY = TODAY.day;
  const NEXT = PLAN.day;
  const refs = (...ids: number[]) => ids.map((id) => ({ kind: "task" as const, id }));
  const two = () => sticky(1, "s", [task(1, "A"), task(2, "B")]);
  const planned = (today: string, plan: string, ...ids: number[]): BoardDto => ({ layout: "grid", stickies: [two()], today: { day: today, items: [], previous: null }, plan: { day: plan, items: refs(...ids) }, signals: [] });
  function start(...ids: number[]) {
    const context = setup(two());
    context.client.setQueryData(todoBoardQueryKey, { kind: "ok" as const, data: planned(DAY, NEXT, ...ids) });
    const items = () => context.cached()!.plan.items.map((i) => i.id);
    return { ...context, items };
  }

  it("đưa vào, đổi chỗ: gửi đúng ngày của khu và chỉ vá khu", async () => {
    const { calls, items, cached } = start(1);
    const added = chooseForToday({ day: NEXT, taskId: 2, chosen: true }, "Đã đưa");
    expect(calls[0]).toMatchObject({ url: "/api/todo/today/item", body: { day: NEXT, item: { kind: "task", id: 2 }, chosen: true } });
    calls[0]!.answer(200, { ok: true });
    expect(await added).toBe(true);
    expect([items(), cached()!.today.items]).toEqual([[1, 2], []]);
    const sent = calls.length;
    const moved = placeTodayItem({ day: NEXT, taskId: 2, beforeId: 1 }, "");
    calls[sent]!.answer(200, { ok: true });
    await moved;
    expect(items()).toEqual([2, 1]);
  });

  it.each([
    [500, "internal", "Chưa cập nhật được Thứ Ba 08/12. Hãy thử lại."],
    [409, "today_limit", "Thứ Ba 08/12 đã có 20 việc. Bỏ bớt rồi thêm."],
    [409, "day_changed", "Đã sang ngày mới. Hãy chọn lại."],
    [409, "place_changed", "Bảng vừa đổi ở nơi khác. Hãy thử lại."],
    [404, "task_not_found", "Việc này không còn trên bảng."],
  ])("%i %s: khu giữ như trước, câu lỗi nói đúng ngày", async (status, code, message) => {
    const { calls, items } = start(1);
    const result = chooseForToday({ day: NEXT, taskId: 2, chosen: true }, "Đã đưa");
    calls[0]!.answer(status, { error: code });
    expect(await result).toBe(false);
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(items()).toEqual([1]);
  });

  it("lỗi đổi chỗ trong khu cũng nói ngày của khu", async () => {
    const { calls } = start(1, 2);
    const result = placeTodayItem({ day: NEXT, taskId: 2, beforeId: 1 }, "");
    calls[0]!.answer(500, { error: "internal" });
    await result;
    expect(dockStore.snapshot().boardError).toBe("Chưa cập nhật được Thứ Ba 08/12. Hãy thử lại.");
  });

  it.each([
    ["đã ghi: hiện luôn, không báo lỗi", planned(DAY, NEXT, 1, 2), [1, 2], null],
    ["chưa ghi: báo lỗi của ngày kế hoạch", planned(DAY, NEXT, 1), [1], "Chưa cập nhật được Thứ Ba 08/12. Hãy thử lại."],
    ["đã qua quá ngày đó: báo ngày mới", planned("2026-12-09", "2026-12-10"), [1], "Đã sang ngày mới. Hãy chọn lại."],
  ])("mất câu trả lời, đọc lại thấy %s", async (_label, reread, shown, error) => {
    const { calls, items } = start(1);
    const result = chooseForToday({ day: NEXT, taskId: 2, chosen: true });
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, reread);
    await result;
    expect(dockStore.snapshot().boardError).toBe(error);
    expect(items()).toEqual(shown);
  });

  it("mất câu trả lời, qua nửa đêm ngày kế hoạch đã là hôm nay và mục đã ở đó: không báo lỗi", async () => {
    const { calls } = start();
    const result = chooseForToday({ day: NEXT, taskId: 2, chosen: true });
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, { ...planned(NEXT, "2026-12-09"), today: { day: NEXT, items: refs(2), previous: null } });
    expect(await result).toBe(true);
    expect(dockStore.snapshot().boardError).toBeNull();
  });
});

describe("openChild (157 AC-7, AC-15)", () => {
  it("bảng tự do thì gửi kèm chỗ (159 AC-6), lưới thì thân rỗng", () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    void openChild(1, "A", { x: 296, y: 48 });
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/tasks/1/child", body: { spot: { x: 296, y: 48 } } });
  });

  const childOfOne: StickyDto = { id: 9, name: null, color: null, parent: { kind: "task", id: 1 }, position: 2, spot: null, doneCount: 0, tasks: [] };
  const root = sticky(1, "s", [task(1, "A")]);

  it("gửi, đọc lại bảng rồi mới trả sticky con; đang gửi thì lệnh thứ hai bị bỏ qua", async () => {
    const { calls, cached } = setup(root);
    const result = openChild(1, "A");
    expect(await openChild(1, "A")).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/tasks/1/child", body: {} });
    calls[0]!.answer(200, childOfOne);
    await settle();
    expect(cached()!.stickies).toHaveLength(1);
    calls[1]!.answer(200, boardOf(root, childOfOne));
    expect(await result).toBe(9);
    expect(cached()!.stickies.map((s) => s.id)).toEqual([1, 9]);
    expect(arrangeStore.get().pending).toBeNull();
  });

  it("mất câu trả lời mà đọc lại thấy sticky con là mở xong; không thấy thì báo lỗi", async () => {
    const { calls } = setup(root);
    const lost = openChild(1, "A");
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, boardOf(root, childOfOne));
    expect(await lost).toBe(9);
    expect(dockStore.snapshot().boardError).toBeNull();

    const failed = openChild(1, "A");
    calls[2]!.drop();
    await settle();
    calls[3]!.answer(200, boardOf(root));
    expect(await failed).toBeNull();
    expect(dockStore.snapshot().boardError).toBe("Chưa mở được sticky con cho “A”. Hãy thử lại.");
  });

  const full = sticky(1, "s", [task(1, "A"), task(2), task(3)]);
  const next = sticky(2, "t");
  const written: ReadonlyArray<[string, (calls: Call[]) => Promise<void>, (cached: BoardDto) => void]> = [
    [
      "tick",
      async (calls) => {
        tickQueue.set({ taskId: 2, stickyId: 1, title: "t2" }, true);
        calls.at(-1)!.answer(200, task(2, "t2", "2026-12-07T01:00:00.000Z"));
        await settle();
      },
      (board) => expect(board.stickies[0]!.tasks.find((t) => t.id === 2)!.doneAt).not.toBeNull(),
    ],
    [
      "xoá",
      async (calls) => {
        const removed = deleteTask({ taskId: 3, title: "t3" });
        calls.at(-1)!.answer(200, {});
        await removed;
      },
      (board) => expect(board.stickies[0]!.tasks.map((t) => t.id)).toEqual([1, 2]),
    ],
    [
      "ghi nhanh",
      async (calls) => {
        quickAddQueue.add("k4", 1, "t4");
        calls.at(-1)!.answer(200, task(4));
        await settle();
      },
      (board) => expect(board.stickies[0]!.tasks.map((t) => t.id)).toEqual([1, 2, 3, 4]),
    ],
  ];

  it.each(written)("%s xong trong lúc đọc lại còn treo: bản đọc cũ không ghi đè", async (_name, write, expected) => {
    const { calls, invalidate, cached } = setup(full, next);
    const result = openChild(1, "A");
    calls[0]!.answer(200, childOfOne);
    await settle();
    const read = calls[1]!;
    await write(calls);
    invalidate.mockClear();
    read.answer(200, boardOf(full, childOfOne, { ...next, position: 3 }));
    expect(await result).toBe(9);
    expected(cached()!);
    expect(cached()!.stickies.map((s) => [s.id, s.position])).toEqual([[1, 1], [9, 2], [2, 3]]);
    expect(invalidate).toHaveBeenCalled();
  });

  it("việc đã bị xoá ở nơi khác: trả `gone`, gỡ dòng và báo", async () => {
    const { calls, cached, invalidate } = setup(root);
    const result = openChild(1, "A");
    calls[0]!.answer(404, { error: "task_not_found" });
    expect(await result).toBe("gone");
    expect(cached()!.stickies[0]!.tasks).toEqual([]);
    expect(dockStore.snapshot().boardError).toBe("Việc này không còn trên bảng.");
    expect(invalidate).toHaveBeenCalled();
  });

  it.each([
    [409, "task_done", "Việc này đã xong. Bỏ tick rồi mở sticky con."],
    [500, "internal", "Chưa mở được sticky con cho “A”. Hãy thử lại."],
  ])("%s %s", async (status, code, message) => {
    const { calls } = setup(root);
    const result = openChild(1, "A");
    calls[0]!.answer(status, { error: code });
    expect(await result).toBeNull();
    expect(dockStore.snapshot().boardError).toBe(message);
  });
});

describe("tickTask (157 AC-5)", () => {
  it("còn việc con thì không gửi gì, chỉ báo số việc; hết thì gửi", () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    tickTask({ taskId: 1, stickyId: 1, title: "A" }, true, 3);
    expect(calls).toHaveLength(0);
    expect(dockStore.snapshot().notice).toMatchObject({ text: "Còn 3 việc chưa xong trong “A”." });
    tickTask({ taskId: 1, stickyId: 1, title: "A" }, true, 0);
    expect(calls).toHaveLength(1);
  });
});

describe("xoá cả nhánh (157 AC-10)", () => {
  const branch = { stickyIds: new Set([9]), taskIds: new Set([11]), open: 2 };

  it("khay giữ số việc chưa xong trong nhánh; lần tick của việc trong đó không báo gì", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const removed = deleteTask({ taskId: 1, title: "A", branch });
    expect(dockStore.removedHere(11, 9)).toBe(true);
    calls[0]!.answer(200, {});
    await removed;
    expect(dockStore.snapshot().undo).toEqual([{ kind: "task", id: 1, title: "A", openBelow: 2 }]);
  });

  it.each([
    ["parent_deleted", "Việc gốc của sticky này đã bị xoá nên chưa lấy lại được."],
    ["child_sticky_exists", "“A” đang có sticky con khác nên chưa lấy lại được sticky này."],
  ])("hoàn tác bị từ chối %s", async (code, message) => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted({ kind: "sticky", id: 9, name: "A", openCount: 0 });
    const undone = undoDelete();
    calls[0]!.answer(409, { error: code });
    await undone;
    expect(dockStore.snapshot().undoError).toBe(message);
  });
});

describe("finishRoot (158 AC-9)", () => {
  it("bấm lại thì bỏ câu lỗi cũ ngay, rồi gửi tick việc gốc", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]));
    const press = () => finishRoot({ taskId: 1, stickyId: 1, title: "A" }, 0);
    press();
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    dockStore.report("câu lỗi cũ");
    expect(tickQueue.snapshot().errors.size).toBe(1);
    press();
    expect(tickQueue.snapshot().errors.size).toBe(0);
    expect(dockStore.snapshot().boardError).toBeNull();
    expect(calls[1]).toMatchObject({ method: "PUT", url: "/api/todo/tasks/1/done", body: { done: true } });
  });
});

/** P (việc 1) đã xong, sticky con 9 đã đóng: việc 11 bên trong đã xong. */
const closedChild = (doneAt: string | null = "2026-12-07T01:00:00.000Z"): StickyDto => ({
  id: 9, name: null, color: null, parent: { kind: "task", id: 1 }, position: 2, spot: null, doneCount: 0, tasks: [task(11, "con", doneAt)],
});
const doneRoot = sticky(1, "s", [task(1, "P", "2026-12-07T01:00:00.000Z")]);

describe("hoàn tác, chuyển: bỏ câu lỗi cũ lúc bắt đầu (158 AC-7)", () => {
  const item = { kind: "task", id: 2, title: "B" } as const;

  it("hoàn tác lỗi, bấm lại: việc gốc tự mở lại trước khi xong thì khay ghi được câu đó", async () => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted(item);
    const first = undoDelete();
    calls[0]!.answer(500, { error: "internal" });
    await first;
    expect(dockStore.snapshot().undoError).not.toBeNull();
    dockStore.report("lỗi của bảng");
    dockStore.undoFailed("chưa hoàn tác được");

    const again = undoDelete();
    expect(dockStore.snapshot()).toMatchObject({ undoError: null, boardError: null });
    dockStore.reopened("P tự mở lại", "P");
    calls[1]!.answer(200, {});
    await again;
    expect(dockStore.snapshot()).toMatchObject({ undo: [], undoError: null, notice: { text: "P tự mở lại" } });
  });

  it("lỗi mới đến giữa chừng chặn câu tự mở lại: khay vẫn ghi đã lấy lại", async () => {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted(item);
    const result = undoDelete();
    dockStore.report("lỗi khác");
    dockStore.reopened("P tự mở lại", "P");
    calls[0]!.answer(200, {});
    await result;
    expect(dockStore.snapshot()).toMatchObject({ boardError: null, notice: { kind: "restored", text: "Đã lấy lại “B”." } });
  });

  it("chuyển việc bỏ lỗi hoàn tác cũ, để câu tự mở lại hiện được", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "A")]), sticky(2, "t"));
    dockStore.deleted(item);
    dockStore.undoFailed("chưa hoàn tác được");
    const moved = moveTask({ taskId: 1, stickyId: 2, title: "A", stickyName: "t" });
    expect(dockStore.snapshot().undoError).toBeNull();
    dockStore.reopened("P tự mở lại", "P");
    calls[0]!.answer(200, { ok: true });
    await moved;
    expect(dockStore.snapshot().notice?.text).toBe("P tự mở lại");
  });

  it("bỏ cả câu Hiện lại đang ghi lỗi", async () => {
    const { calls } = setup(doneRoot);
    showRoot({ taskId: 1, stickyId: 1, title: "P" });
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    dockStore.child({ taskId: 1, stickyId: 1, title: "P" }, "đã ẩn");
    dockStore.deleted(item);
    void undoDelete();
    expect(dockStore.snapshot().notice).toBeNull();
  });
});

describe("tick đóng sticky con thì bỏ câu lỗi cũ (158 AC-2)", () => {
  it.each([
    ["tick việc gốc", true, true, null],
    ["bỏ tick việc gốc", false, true, "lỗi cũ"],
    ["tick việc thường", true, false, "lỗi cũ"],
  ])("%s", (_label, done, closes, error) => {
    setup(sticky(1, "s", [task(1, "A")]));
    dockStore.report("lỗi cũ");
    tickTask({ taskId: 1, stickyId: 1, title: "A" }, done, 0, closes);
    expect(dockStore.snapshot().boardError).toBe(error);
  });
});

describe("hoàn tác vào chỗ ẩn (158 AC-10)", () => {
  const page = (shown: boolean) => vi.stubGlobal("document", { querySelector: () => (shown ? {} : null) });

  async function undo(item: Parameters<typeof dockStore.deleted>[0], reread: BoardDto) {
    const { calls } = setup(sticky(1, "s"));
    dockStore.deleted(item);
    const result = undoDelete();
    calls[0]!.answer(200, {});
    await settle();
    calls[1]!.answer(200, reread);
    await result;
    return dockStore.snapshot().notice;
  }

  const board = boardOf(doneRoot, closedChild());
  const root = { taskId: 1, stickyId: 1, title: "P" };

  it.each([
    [{ kind: "task", id: 11, title: "con", inChild: true }, "Đã lấy lại “con”, nằm trong sticky con đang ẩn.", "con"],
    [{ kind: "sticky", id: 9, name: "P", openCount: 0, inChild: true }, "Đã lấy lại sticky “P”, đang ẩn vì việc gốc đã xong.", "P"],
  ] as const)("%o: câu kèm Hiện lại", async (item, text, full) => {
    page(false);
    expect(await undo(item, board)).toMatchObject({ kind: "child", text, full, root });
  });

  it.each([
    ["sticky còn hiện vì đang giữ chữ", true, board],
    ["việc gốc chưa xong", false, boardOf(sticky(1, "s", [task(1, "P")]), closedChild())],
  ])("%s: câu đã lấy lại thường", async (_label, shown, reread) => {
    page(shown);
    expect(await undo({ kind: "task", id: 11, title: "con", inChild: true }, reread)).toMatchObject({ kind: "restored" });
  });
});

describe("mở sticky con khi việc đã đóng ở nơi khác (158 AC-8)", () => {
  it("báo như task_done, không vá sticky con vào cache", async () => {
    const { calls, cached } = setup(sticky(1, "s", [task(1, "P")]));
    const result = openChild(1, "P");
    calls[0]!.answer(200, closedChild());
    await settle();
    calls[1]!.answer(200, boardOf(doneRoot, closedChild()));
    expect(await result).toBeNull();
    expect(cached()!.stickies.map((s) => s.id)).toEqual([1]);
    expect(dockStore.snapshot().boardError).toBe("Việc này đã xong. Bỏ tick rồi mở sticky con.");
    expect(arrangeStore.get().pending).toBeNull();
  });
});

describe("lần tick lỗi nhớ nơi phát lệnh (158 AC-9)", () => {
  const target = { taskId: 1, stickyId: 1, title: "P" };

  it.each([
    ["finish", () => finishRoot(target, 0)],
    ["show", () => showRoot(target)],
    ["toggle", () => tickTask(target, true, 0, true)],
  ])("%s", async (origin, send) => {
    const { calls } = setup(sticky(1, "s", [task(1, "P")]));
    send();
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    expect(tickQueue.snapshot().errors.get(1)).toMatchObject({ taskId: 1, origin });
  });

  it("bấm ô tick khi lệnh từ nút còn đang gửi: lỗi thuộc về lần bấm sau cùng", async () => {
    const { calls } = setup(sticky(1, "s", [task(1, "P")]));
    finishRoot(target, 0);
    tickTask(target, false, 0);
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    calls[1]!.answer(500, { error: "internal" });
    await settle();
    expect(tickQueue.snapshot().errors.get(1)).toMatchObject({ done: false, origin: "toggle" });
  });
});

describe("lấy lại cách xếp cũ (159 AC-12)", () => {
  const old = [{ stickyId: 1, x: 500, y: 0 }];
  const layouts = (calls: Call[]) => calls.filter((c) => c.url === "/api/todo/layout").map((c) => c.body);
  const answerLayout = async (calls: Call[], status: number, error = "internal") => {
    calls.filter((c) => c.url === "/api/todo/layout").at(-1)!.answer(status, status === 200 ? { ok: true } : { error });
    await settle();
  };
  const notice = () => dockStore.snapshot().notice;
  async function arranged() {
    const world = setup(sticky(1, "s"));
    const done = arrangeFromGrid([{ stickyId: 1, x: 10, y: 20 }], old, "lỗi kéo");
    await answerLayout(world.calls, 200);
    await done;
    world.calls.length = 0;
    return world;
  }

  it("server đã lưu lần kéo từ lưới và có chỗ cũ mới hiện câu", async () => {
    await arranged();
    expect(notice()).toMatchObject({ kind: "replaced", spots: old });
  });

  it("chưa từng xếp thì không có câu", async () => {
    const { calls } = setup(sticky(1, "s"));
    const done = arrangeFromGrid([{ stickyId: 1, x: 10, y: 20 }], [], "lỗi kéo");
    await answerLayout(calls, 200);
    await done;
    expect(notice()).toBeNull();
  });

  it("về lưới rồi mới sang tự do với chỗ cũ; xong thì mất câu và đọc cho trình đọc màn hình", async () => {
    const { calls } = await arranged();
    const done = restoreLayout();
    void restoreLayout();
    expect(layouts(calls)).toEqual([{ layout: "grid" }]);
    await answerLayout(calls, 200);
    expect(layouts(calls)).toEqual([{ layout: "grid" }, { layout: "free", spots: old }]);
    await answerLayout(calls, 200);
    // `true`: nút đã mất, Dock đưa focus đi.
    expect(await done).toBe(true);
    expect(notice()).toBeNull();
    expect(arrangeStore.get().announcement).toBe("Đã lấy lại cách xếp cũ.");
  });

  it("lệnh về lưới lỗi: không gửi lệnh thứ hai, câu thành lỗi, bấm lại gửi cả hai", async () => {
    const { calls } = await arranged();
    const done = restoreLayout();
    await answerLayout(calls, 500);
    expect(await done).toBe(false);
    expect(layouts(calls)).toHaveLength(1);
    expect(notice()).toMatchObject({ kind: "replaced", failed: true, gridDone: false });
    void restoreLayout();
    expect(layouts(calls).at(-1)).toEqual({ layout: "grid" });
  });

  it("lệnh thứ hai lỗi: bấm lại chỉ gửi lệnh thứ hai", async () => {
    const { calls } = await arranged();
    const done = restoreLayout();
    await answerLayout(calls, 200);
    await answerLayout(calls, 500);
    await done;
    expect(notice()).toMatchObject({ kind: "replaced", failed: true, gridDone: true });
    calls.length = 0;
    void restoreLayout();
    expect(layouts(calls)).toEqual([{ layout: "free", spots: old }]);
  });

  it("tab khác vừa xếp tự do: báo bảng đã đổi, mất nút", async () => {
    const { calls } = await arranged();
    const done = restoreLayout();
    await answerLayout(calls, 200);
    await answerLayout(calls, 409, "layout_changed");
    expect(await done).toBe(true);
    expect(notice()).toBeNull();
    expect(dockStore.snapshot().boardError).toBe("Bảng vừa đổi ở nơi khác. Hãy thử lại.");
  });
});

describe("lần dời của thứ vừa xoá (159 AC-9)", () => {
  const gone = "Sticky này không còn trên bảng.";

  it("chính tab này xoá sticky: lần dời nhận 404 thì im lặng", async () => {
    const { calls } = setup(sticky(1, "s"), sticky(2, "t"));
    moveSticky(2, "t", { x: 5, y: 5 });
    moveSticky(2, "t", { x: 9, y: 9 });
    void deleteSticky({ stickyId: 2, name: "t", openCount: 0 });
    calls[0]!.answer(404, { error: "sticky_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBeNull();
  });

  it("chính tab này xoá cả nhánh: sticky con đang dời cũng im lặng", async () => {
    const { calls } = setup(sticky(1, "s"), sticky(2, "t"));
    moveSticky(2, "t", { x: 5, y: 5 });
    void deleteSticky({ stickyId: 1, name: "s", openCount: 0, branch: { taskIds: new Set(), stickyIds: new Set([1, 2]), open: 0 } });
    calls[0]!.answer(404, { error: "sticky_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBeNull();
  });

  it("xoá ở tab khác thì vẫn báo", async () => {
    const { calls } = setup(sticky(1, "s"), sticky(2, "t"));
    moveSticky(2, "t", { x: 5, y: 5 });
    void deleteSticky({ stickyId: 1, name: "s", openCount: 0 });
    calls.find((c) => c.url === "/api/todo/stickies/2/spot")!.answer(404, { error: "sticky_not_found" });
    await settle();
    expect(dockStore.snapshot().boardError).toBe(gone);
  });
});

describe("đổi người lúc lệnh đổi kiểu bảng đang chạy (159)", () => {
  it("câu trả lời ok tới muộn không vá bảng của người sau", async () => {
    const { calls, client, cached } = setup(sticky(1, "s"));
    const done = switchLayout({ layout: "free" }, { failed: "lỗi" });
    switchOwner("lan");
    client.setQueryData(todoBoardQueryKey, loaded(sticky(7, "của lan")));
    calls[0]!.answer(200, { ok: true });
    expect(await done).toBe("dropped");
    await settle();
    expect(cached()).toEqual(boardOf(sticky(7, "của lan")));
  });
});

describe("tạo hay mở sticky con lúc lệnh sang tự do chưa xong (159 AC-6)", () => {
  const spot = { x: 296, y: 48 };
  const body = { name: "mới", color: 1, clientKey: "k", spot };
  const posts = (calls: Call[]) => calls.filter((c) => c.method === "POST");
  const children = (calls: Call[]) => calls.filter((c) => c.url === "/api/todo/tasks/1/child");

  it("không có lệnh nào chờ: gửi ngay, kèm chỗ", () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    void createSticky(body);
    expect(calls[0]).toMatchObject({ method: "POST", url: "/api/todo/stickies", body });
  });

  it("chờ lệnh đổi kiểu rồi mới gửi, giữ spot", async () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    void switchLayout({ layout: "free" }, { failed: "lỗi" });
    void createSticky(body);
    void openChild(1, "A", spot);
    expect(calls).toHaveLength(1);
    calls[0]!.answer(200, { ok: true });
    await settle();
    expect(posts(calls)[0]!.body).toEqual(body);
    expect(children(calls)[0]!.body).toEqual({ spot });
  });

  it("lệnh đổi kiểu lỗi: vẫn tạo được, không kèm chỗ", async () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    void switchLayout({ layout: "free" }, { failed: "lỗi" });
    void createSticky(body);
    void openChild(1, "A", spot);
    calls[0]!.answer(500, { error: "internal" });
    await settle();
    expect(posts(calls)[0]!.body).toEqual({ name: "mới", color: 1, clientKey: "k" });
    expect(children(calls)[0]!.body).toEqual({});
  });

  it("đổi người trong lúc chờ: không gửi gì cho người sau", async () => {
    const { calls } = setup(sticky(1, "s", [task(1)]));
    void switchLayout({ layout: "free" }, { failed: "lỗi" });
    const created = createSticky(body);
    const opened = openChild(1, "A", spot);
    switchOwner("lan");
    expect(await created).toEqual({ kind: "unclear" });
    expect(await opened).toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe("cờ Quan trọng và hạn (150a AC-11, AC-12)", () => {
  const two = () => sticky(1, "s", [task(1, "A"), task(2, "B")]);
  function start(signals: BoardDto["signals"] = []) {
    const context = setup(two());
    context.client.setQueryData(todoBoardQueryKey, { kind: "ok" as const, data: { ...boardOf(two()), signals } });
    const now = () => context.cached()!.signals;
    return { ...context, now };
  }
  const item = { kind: "task" as const, id: 1 };

  it("cờ: lệnh chờ để màn vẽ ngay; xong thì vá cache", async () => {
    const { calls, now } = start();
    const result = chooseImportant({ taskId: 1, important: true }, "A");
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/signals/important", body: { item, important: true } });
    expect(arrangeStore.get()).toEqual({ pending: { kind: "important", taskId: 1, important: true }, announcement: "Đã đánh dấu “A” là Quan trọng" });
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(now()).toEqual([{ item, important: true, importantAt: null, due: null, doing: false }]);
    expect(arrangeStore.get().pending).toBeNull();
  });

  it.each([
    [500, "internal", "Chưa cập nhật được “A”. Hãy thử lại."],
    [409, "task_done", "Việc này đã xong. Bỏ tick rồi đánh dấu."],
  ])("cờ %i %s: cache giữ nguyên, có câu lỗi", async (status, code, message) => {
    const { calls, now } = start();
    const result = chooseImportant({ taskId: 1, important: true }, "A");
    calls[0]!.answer(status, { error: code });
    await result;
    expect(now()).toEqual([]);
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
  });

  it("cờ: mất câu trả lời mà đọc lại thấy đã ghi thì xong, không câu lỗi", async () => {
    const { calls, now } = start();
    const result = chooseImportant({ taskId: 1, important: true }, "A");
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, { ...boardOf(two()), signals: [{ item, important: true, importantAt: null, due: null, doing: false }] });
    await result;
    expect(now()).toEqual([{ item, important: true, importantAt: null, due: null, doing: false }]);
    expect(dockStore.snapshot().boardError).toBeNull();
  });

  it("hạn: không vá gì trước câu trả lời; xong thì chỉ vá hạn", async () => {
    const { calls, now } = start([{ item, important: true, importantAt: null, due: null, doing: false }]);
    const result = saveDue(1, "A", "2026-12-04");
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/signals/due", body: { item, due: "2026-12-04" } });
    expect(now()).toEqual([{ item, important: true, importantAt: null, due: null, doing: false }]);
    calls[0]!.answer(200, { ok: true });
    expect(await result).toBe("saved");
    expect(now()).toEqual([{ item, important: true, importantAt: null, due: "2026-12-04", doing: false }]);
    expect(arrangeStore.get().announcement).toBe("Hạn của “A”: Thứ Sáu 04/12/2026");
  });

  it.each([
    [500, "internal", "failed"],
    [409, "task_done", "done"],
    [404, "task_not_found", "gone"],
  ] as const)("hạn %i %s → %s", async (status, code, outcome) => {
    const { calls } = start();
    const result = saveDue(1, "A", "2026-12-04");
    calls[0]!.answer(status, { error: code });
    expect(await result).toBe(outcome);
  });

  it("hạn: mất câu trả lời thì là chưa lưu", async () => {
    const { calls } = start();
    const result = saveDue(1, "A", null);
    calls[0]!.drop();
    expect(await result).toBe("failed");
  });
});

describe("195 nhãn Đang làm (AC-6, AC-7, AC-8)", () => {
  const two = () => sticky(1, "s", [task(1, "A"), task(2, "B")]);
  const item = { kind: "task" as const, id: 1 };
  const signal = (doing: boolean, important = false) => ({ item, important, importantAt: null, due: null, doing });
  function start(signals: BoardDto["signals"] = []) {
    const context = setup(two());
    context.client.setQueryData(todoBoardQueryKey, { kind: "ok" as const, data: { ...boardOf(two()), signals } });
    return { ...context, now: () => context.cached()!.signals };
  }

  it("lệnh chờ để màn vẽ ngay; xong thì vá cache, cờ giữ nguyên", async () => {
    const { calls, now } = start([signal(false, true)]);
    const result = chooseDoing({ taskId: 1, doing: true }, "A");
    expect(calls[0]).toMatchObject({ method: "PUT", url: "/api/todo/signals/doing", body: { item, doing: true } });
    expect(arrangeStore.get()).toEqual({ pending: { kind: "doing", taskId: 1, doing: true }, announcement: "Đã đánh dấu “A” là Đang làm" });
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(now()).toEqual([signal(true, true)]);
    expect(arrangeStore.get().pending).toBeNull();
  });

  it("bỏ nhãn của việc chỉ có nhãn thì hết phần tử", async () => {
    const { calls, now } = start([signal(true)]);
    const result = chooseDoing({ taskId: 1, doing: false }, "A");
    expect(arrangeStore.get().announcement).toBe("Đã bỏ Đang làm của “A”");
    calls[0]!.answer(200, { ok: true });
    await result;
    expect(now()).toEqual([]);
  });

  it.each([
    [500, "internal", "Chưa cập nhật được “A”. Hãy thử lại."],
    [409, "task_done", "Việc này đã xong. Bỏ tick rồi đánh dấu."],
    [404, "task_not_found", "Việc này không còn trên bảng."],
  ])("%i %s: có câu lỗi, không có nhãn", async (status, code, message) => {
    const { calls, now } = start();
    const result = chooseDoing({ taskId: 1, doing: true }, "A");
    calls[0]!.answer(status, { error: code });
    await result;
    expect(now()).toEqual([]);
    expect(dockStore.snapshot().boardError).toBe(message);
    expect(arrangeStore.get()).toEqual({ pending: null, announcement: "" });
  });

  it("mất câu trả lời mà đọc lại thấy đã ghi thì xong, không câu lỗi", async () => {
    const { calls, now } = start();
    const result = chooseDoing({ taskId: 1, doing: true }, "A");
    calls[0]!.drop();
    await settle();
    calls[1]!.answer(200, { ...boardOf(two()), signals: [signal(true)] });
    await result;
    expect(now()).toEqual([signal(true)]);
    expect(dockStore.snapshot().boardError).toBeNull();
  });
});
