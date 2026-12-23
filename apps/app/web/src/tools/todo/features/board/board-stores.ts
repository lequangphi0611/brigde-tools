import type { QueryClient } from "@tanstack/react-query";
import { loadWithTimeout, type Loaded } from "../../../../shared/api/polled.ts";
import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";
import { fetchBoard, postTask, putTaskDone, todoBoardQueryKey, type BoardDto } from "./api.ts";
import { withNewTask, withTask } from "./board-logic.ts";
import { createQuickAddQueue } from "./quick-add-sender.ts";
import { createTickQueue } from "./tick-sender.ts";

/**
 * Hàng chờ ghi nhanh và tick giữ ở cấp module (một bộ cho mỗi lần tải trang), không ở component: rời trang vẫn gửi tiếp.
 * Không lưu `localStorage`: tên việc không nằm lại trên máy dùng chung.
 */
let client: QueryClient | null = null;

export function bindBoardClient(next: QueryClient): void {
  client = next;
}

/** Huỷ lượt đọc đang chạy (có thể được trả lời trước lần ghi) rồi vá bảng trong cache. */
export async function patchBoard(queryClient: QueryClient, patch: (board: BoardDto) => BoardDto): Promise<void> {
  await queryClient.cancelQueries({ queryKey: todoBoardQueryKey });
  queryClient.setQueryData<Loaded<BoardDto>>(todoBoardQueryKey, (old) => (old?.kind === "ok" ? { kind: "ok", data: patch(old.data) } : old));
}

const reloadBoard = (): void => void client?.invalidateQueries({ queryKey: todoBoardQueryKey });

export const quickAddQueue = createQuickAddQueue({
  post: (item) => postTask(item.stickyId, { title: item.title, clientKey: item.clientKey }),
  async saved(stickyId, task) {
    if (client === null) return;
    await patchBoard(client, (board) => withNewTask(board, stickyId, task));
    reloadBoard();
  },
  async reread(signal) {
    const result = await loadWithTimeout(fetchBoard, signal);
    return result.kind === "ok" ? result.data : null;
  },
  reload: reloadBoard,
});

export const tickQueue = createTickQueue({
  put: putTaskDone,
  async saved(task) {
    if (client !== null) await patchBoard(client, (board) => withTask(board, task));
  },
  settled: reloadBoard,
});

/** Đổi người sở hữu hàng chờ và tick: cùng người thì giữ, người khác thì bỏ hết. */
export function switchOwner(username: string): void {
  if (quickAddQueue.snapshot().owner === username) return;
  tickQueue.reset();
  quickAddQueue.setOwner(username);
}

onSignIn(switchOwner);
onSignOut(() => {
  quickAddQueue.signOut();
  tickQueue.reset();
});

/** Đóng hay tải lại tab khi còn dòng đang lưu hoặc chưa lưu thì trình duyệt hỏi (kể cả khi đang ở trang khác trong app). */
const askBeforeLeave = (event: BeforeUnloadEvent): void => {
  event.preventDefault();
  event.returnValue = "";
};
quickAddQueue.subscribe(() => {
  if (quickAddQueue.snapshot().items.length > 0) window.addEventListener("beforeunload", askBeforeLeave);
  else window.removeEventListener("beforeunload", askBeforeLeave);
});
