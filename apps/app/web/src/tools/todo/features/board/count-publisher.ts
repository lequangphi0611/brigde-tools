import type { QueryClient } from "@tanstack/react-query";
import { publishTodayCount, setBoardBusy } from "../today-count/index.ts";
import { todoBoardQueryKey } from "./api.ts";
import { withCommand } from "./board-command.ts";
import { arrangeStore, cachedBoard, quickAddQueue, tickQueue } from "./board-stores.ts";
import { countSource, openTodayCount } from "./today-logic.ts";

/**
 * Đưa số suy từ bảng lên menu (196). Ở cấp module như `board-stores.ts`: rời trang lúc tick đang gửi thì vẫn theo tới khi có câu trả lời,
 * ghi số cuối rồi mới giao lại cho route đếm.
 */
let client: QueryClient | null = null;
let pages = 0;
let wasBusy = false;

/** Đúng số của dải: bảng trong cache + lệnh đang gửi + lần tick đang gửi. */
function count(): number | null {
  const board = cachedBoard();
  if (board === null) return null;
  const command = arrangeStore.get().pending;
  return openTodayCount(command === null ? board : withCommand(board, command), tickQueue.snapshot().intents);
}

function sync(): void {
  if (client === null) return;
  const ticking = tickQueue.snapshot().intents.size > 0;
  const arranging = arrangeStore.get().pending !== null;
  const owner = quickAddQueue.snapshot().owner;
  // `wasBusy`: vừa thôi bận sau khi đã rời trang thì còn ghi một lần cuối.
  if (owner !== null && (wasBusy || countSource({ pageOpen: pages > 0, ticking, arranging }) === "board")) publishTodayCount(client, owner, count);
  wasBusy = ticking || arranging;
  setBoardBusy(wasBusy);
}

tickQueue.subscribe(sync);
arrangeStore.subscribe(sync);

/** Trang `/todo` đang mở; trả hàm gọi khi rời trang. Gọi sau `bindBoardClient` và `switchOwner`. */
export function openCountSource(next: QueryClient): () => void {
  if (client !== next) {
    client = next;
    next.getQueryCache().subscribe((event) => {
      const [tool, resource] = event.query.queryKey;
      if (event.type === "updated" && tool === todoBoardQueryKey[0] && resource === todoBoardQueryKey[1]) sync();
    });
  }
  pages++;
  sync();
  return () => {
    pages--;
    sync();
  };
}
