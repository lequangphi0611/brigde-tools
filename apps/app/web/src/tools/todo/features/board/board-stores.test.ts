import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifySignOut } from "../../../../shared/api/session-signals.ts";
import { todoBoardQueryKey, type BoardDto, type StickyDto, type TaskDto } from "./api.ts";
import { bindBoardClient, quickAddQueue } from "./board-stores.ts";

const KEY = "0".repeat(32);
const PLAN = { day: "2026-12-08", items: [] };
const TODAY = { day: "2026-12-07", items: [], previous: null };
const task = (id: number, clientKey: string, title = `t${id}`): TaskDto => ({ id, stickyId: 1, title, clientKey, createdAt: "2026-01-01T00:00:00.000Z", doneAt: null, position: id });
const sticky = (id: number, name: string, tasks: TaskDto[] = []): StickyDto => ({ id, name, color: 1, parent: null, position: id, spot: null, doneCount: 0, tasks });
const loaded = (...stickies: StickyDto[]) => ({ kind: "ok" as const, data: { layout: "grid" as const, today: TODAY, plan: PLAN, signals: [], stickies } });
const cached = (client: QueryClient): BoardDto | undefined => client.getQueryData<ReturnType<typeof loaded>>(todoBoardQueryKey)?.data;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** POST mất mạng (chưa rõ), GET bảng bị giữ tới khi test thả. */
function network() {
  const reads: Array<{ readonly signal: AbortSignal; readonly answer: (board: BoardDto) => void; readonly fail: () => void }> = [];
  vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return Promise.reject(new TypeError("offline"));
    return new Promise<Response>((resolve, reject) => {
      reads.push({ signal: init!.signal!, answer: (board) => resolve(new Response(JSON.stringify(board))), fail: () => reject(new TypeError("offline")) });
    });
  });
  return reads;
}

function setup() {
  const client = new QueryClient();
  client.setQueryData(todoBoardQueryKey, loaded(sticky(1, "Của Mai")));
  bindBoardClient(client);
  quickAddQueue.setOwner("mai");
  const invalidate = vi.spyOn(client, "invalidateQueries");
  return { client, invalidate };
}

beforeEach(() => vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined }));
afterEach(() => {
  notifySignOut();
  vi.unstubAllGlobals();
});

describe("đọc lại bảng sau kết quả chưa rõ (145 AC-5, AC-6)", () => {
  it("đăng xuất lúc đang đọc: huỷ GET, bảng người trước không vào cache của người sau", async () => {
    const reads = network();
    const { client, invalidate } = setup();
    quickAddQueue.add(KEY, 1, "Việc của Mai");
    await settle();
    expect(reads).toHaveLength(1);

    notifySignOut();
    client.clear();
    quickAddQueue.setOwner("an");
    client.setQueryData(todoBoardQueryKey, loaded(sticky(2, "Của An")));
    expect(reads[0]!.signal.aborted).toBe(true);
    reads[0]!.answer({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky(1, "Của Mai", [task(1, KEY)])] });
    await settle();

    expect(cached(client)).toEqual({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky(2, "Của An")] });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("ảnh chụp cũ không đè lần ghi mới hơn: chỉ vá riêng việc đã lưu rồi tải lại", async () => {
    const reads = network();
    const { client, invalidate } = setup();
    quickAddQueue.add(KEY, 1, "Việc chưa rõ");
    await settle();
    // Sticky tạo trong lúc lượt đọc đang chạy.
    client.setQueryData(todoBoardQueryKey, loaded(sticky(1, "Của Mai"), sticky(3, "Mới tạo")));
    reads[0]!.answer({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky(1, "Của Mai", [task(5, KEY)])] });
    await vi.waitFor(() => expect(quickAddQueue.snapshot().items).toHaveLength(0));

    expect(cached(client)).toEqual({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky(1, "Của Mai", [task(5, KEY)]), sticky(3, "Mới tạo")] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: todoBoardQueryKey });
  });

  it("không đọc được bảng: giữ cache, vẫn tải lại", async () => {
    const reads = network();
    const { client, invalidate } = setup();
    quickAddQueue.add(KEY, 1, "Việc chưa rõ");
    await settle();
    reads[0]!.fail();
    await vi.waitFor(() => expect(quickAddQueue.snapshot().items[0]?.reason).toBe("maybe_saved"));

    expect(cached(client)).toEqual({ layout: "grid", today: TODAY, plan: PLAN, signals: [], stickies: [sticky(1, "Của Mai")] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: todoBoardQueryKey });
  });
});

describe("phiên đăng nhập đổi khi chưa mở /todo (145 AC-6)", () => {
  it("người khác đăng nhập thì bỏ dòng ngay, cùng người thì giữ", async () => {
    const { notifySignIn } = await import("../../../../shared/api/session-signals.ts");
    const reads = network();
    setup();
    quickAddQueue.add(KEY, 1, "Việc của Mai");
    notifySignIn("mai");
    expect(quickAddQueue.snapshot().items).toHaveLength(1);
    notifySignIn("an");
    expect(quickAddQueue.snapshot()).toEqual({ owner: "an", items: [] });
    await settle();
    expect(reads).toHaveLength(0);
  });
});
