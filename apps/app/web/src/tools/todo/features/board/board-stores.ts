import type { QueryClient } from "@tanstack/react-query";
import { loadWithTimeout, type Loaded } from "../../../../shared/api/polled.ts";
import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";
import { fetchBoard, postTask, putBoardLayout, putStickySpot, putTaskDone, todoBoardQueryKey, type BoardDto } from "./api.ts";
import { withNewTask, withoutSticky, withoutTask, withTask, type StickyPlacement, type TaskPlacement } from "./board-logic.ts";
import { todoCopy } from "./copy.ts";
import { createDockStore } from "./dock-store.ts";
import { createStore } from "./store.ts";
import type { TodayChoice, TodayPlacement } from "./today-logic.ts";
import type { DoingChoice, ImportantChoice } from "./signal-logic.ts";
import { withLayout, withSpot } from "./spot-logic.ts";
import { createSpotQueue } from "./spot-sender.ts";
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

/** Bảng đang có trong cache; `null` = chưa đọc được. */
export function cachedBoard(): BoardDto | null {
  const loaded = client?.getQueryData<Loaded<BoardDto>>(todoBoardQueryKey);
  return loaded?.kind === "ok" ? loaded.data : null;
}

export const reloadBoard = (): void => void client?.invalidateQueries({ queryKey: todoBoardQueryKey });

export const dockStore = createDockStore();

/** `move`: việc sang sticky khác, chờ server rồi mới đổi màn. Lệnh Hôm nay (147) đi chung hàng này. */
export type ArrangeCommand =
  | (TaskPlacement & { readonly kind: "task"; readonly move: boolean })
  | (StickyPlacement & { readonly kind: "sticky" })
  | (TodayChoice & { readonly kind: "today-item" })
  | (TodayPlacement & { readonly kind: "today-place" })
  /** Cờ Quan trọng (150a): hiện ngay như lệnh Hôm nay. */
  | (ImportantChoice & { readonly kind: "important" })
  /** Nhãn Đang làm (195): đi như cờ. */
  | (DoingChoice & { readonly kind: "doing" })
  /** Mở sticky con (157): không vẽ trước, chỉ để các nút báo bận. */
  | { readonly kind: "child"; readonly taskId: number };

export interface ArrangeState {
  /** Lệnh sắp xếp hay chuyển đang gửi: mỗi lúc một lệnh, không có hàng lệnh. */
  readonly pending: ArrangeCommand | null;
  /** Vị trí mới, cho trình đọc màn hình. */
  readonly announcement: string;
}
export const IDLE_ARRANGE: ArrangeState = { pending: null, announcement: "" };
export const arrangeStore = createStore<ArrangeState>(IDLE_ARRANGE);

/** Câu cho vùng `aria-live` của trang, không đụng lệnh đang gửi. */
export const announce = (announcement: string): void => arrangeStore.set({ ...arrangeStore.get(), announcement });

/** Vá cache của trang đang gắn (không làm gì nếu trang chưa từng mở). */
export async function patchCached(patch: (board: BoardDto) => BoardDto): Promise<void> {
  if (client !== null) await patchBoard(client, patch);
}

/** Việc đã bị xoá ở nơi khác: bỏ dòng, báo, đọc lại bảng. */
export async function taskGone(taskId: number): Promise<void> {
  dockStore.report(todoCopy.taskGone);
  await patchCached((board) => withoutTask(board, taskId));
}

/** Đọc lại bảng sau kết quả chưa rõ, không ghi vào cache; `null` = không đọc được. */
export async function rereadBoard(signal: AbortSignal = new AbortController().signal): Promise<BoardDto | null> {
  const result = await loadWithTimeout(fetchBoard, signal);
  return result.kind === "ok" ? result.data : null;
}

export const quickAddQueue = createQuickAddQueue({
  post: (item) => postTask(item.stickyId, { title: item.title, clientKey: item.clientKey }),
  async saved(task) {
    if (client === null) return;
    await patchBoard(client, (board) => withNewTask(board, task));
  },
  reread: rereadBoard,
  reload: reloadBoard,
});

export const tickQueue = createTickQueue({
  put: putTaskDone,
  async saved(task) {
    await patchCached((board) => withTask(board, task));
  },
  async gone(taskId, stickyId) {
    // Chính tab này đang hoặc vừa xoá việc đó (hay sticky của nó): không báo gì.
    if (!dockStore.removedHere(taskId, stickyId)) await taskGone(taskId);
  },
  refused: (title) => dockStore.report(todoCopy.tickRefused(title)),
  settled: reloadBoard,
});

/** Dời sticky và đổi kiểu bảng (159). */
export const spotQueue = createSpotQueue({
  putSpot: putStickySpot,
  putLayout: putBoardLayout,
  savedSpot: (stickyId, spot) => patchCached((board) => withSpot(board, stickyId, spot)),
  savedLayout: (command) => patchCached((board) => withLayout(board, command)),
  reread: () => rereadBoard(),
  async moveFailed({ stickyId, name }, reason) {
    if (reason === "changed") return dockStore.report(todoCopy.placeChanged);
    if (reason === "failed") return dockStore.report(todoCopy.spotFailed(name));
    // Chính tab này đang hoặc vừa xoá sticky (hay cả nhánh): không báo, như tick.
    if (dockStore.removedHere(0, stickyId)) return;
    dockStore.report(todoCopy.stickyGone);
    await patchCached((board) => withoutSticky(board, stickyId));
  },
  settled: reloadBoard,
});

/** Đổi người sở hữu hàng chờ và tick: cùng người thì giữ, người khác thì bỏ hết. */
export function switchOwner(username: string): void {
  if (quickAddQueue.snapshot().owner === username) return;
  tickQueue.reset();
  spotQueue.reset();
  dockStore.reset();
  arrangeStore.set(IDLE_ARRANGE);
  quickAddQueue.setOwner(username);
}

onSignIn(switchOwner);
onSignOut(() => {
  quickAddQueue.signOut();
  tickQueue.reset();
  spotQueue.reset();
  dockStore.reset();
  arrangeStore.set(IDLE_ARRANGE);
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
