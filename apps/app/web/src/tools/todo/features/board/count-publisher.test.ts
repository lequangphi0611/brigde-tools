import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boardBusy, todayCountQueryKey } from "../today-count/index.ts";
import { todoBoardQueryKey, type BoardDto } from "./api.ts";
import { arrangeStore, bindBoardClient, IDLE_ARRANGE, quickAddQueue } from "./board-stores.ts";
import { openCountSource } from "./count-publisher.ts";

const DAY = "2026-12-01";
// `board-stores.ts` hỏi trước khi đóng tab qua `window`.
vi.stubGlobal("window", new EventTarget());
const boardOf = (...chosen: number[]): BoardDto => ({
  layout: "grid",
  stickies: [
    {
      id: 1,
      name: "S",
      color: 1,
      parent: null,
      position: 1,
      spot: null,
      doneCount: 0,
      tasks: [1, 2, 3].map((id) => ({ id, stickyId: 1, title: `t${id}`, clientKey: `k${id}`, createdAt: DAY, doneAt: null, position: id })),
    },
  ],
  today: { day: DAY, items: chosen.map((id) => ({ kind: "task" as const, id })), previous: null },
  plan: { day: "2026-12-02", items: [] },
  signals: [],
});

/** Thông báo của query cache được gộp qua `setTimeout`. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const setup = () => {
  const client = new QueryClient();
  bindBoardClient(client);
  const board = (data: BoardDto) => client.setQueryData(todoBoardQueryKey, { kind: "ok", data });
  const count = () => client.getQueryData<{ data: { openCount: number } }>(todayCountQueryKey("mai"))?.data.openCount;
  quickAddQueue.setOwner("mai");
  return { client, board, count };
};

afterEach(() => arrangeStore.set(IDLE_ARRANGE));

describe("196 AC-3, AC-4: số suy từ bảng khi trang đang mở hay còn lệnh đang gửi", () => {
  it("trang đang mở: ghi ngay và mỗi lần bảng đổi; rời trang rồi thì bảng đổi không ghi nữa", async () => {
    const { client, board, count } = setup();
    board(boardOf(1, 2));
    const close = openCountSource(client);
    expect(count()).toBe(2);
    board(boardOf(1, 2, 3));
    await flush();
    expect(count()).toBe(3);
    close();
    board(boardOf());
    await flush();
    expect(count()).toBe(3);
    expect(boardBusy()).toBe(false);
  });

  it("rời trang lúc lệnh đang gửi: vẫn báo bận; lệnh xong thì ghi số cuối rồi thôi bận", () => {
    const { client, board, count } = setup();
    board(boardOf(1, 2));
    const close = openCountSource(client);
    arrangeStore.set({ pending: { kind: "today-item", day: DAY, taskId: 3, chosen: true }, announcement: "" });
    expect([count(), boardBusy()]).toEqual([3, true]);
    close();
    expect([count(), boardBusy()]).toEqual([3, true]);
    // Lệnh lỗi: bỏ lệnh, bảng không đổi, số về như trước.
    arrangeStore.set(IDLE_ARRANGE);
    expect([count(), boardBusy()]).toEqual([2, false]);
  });
});
