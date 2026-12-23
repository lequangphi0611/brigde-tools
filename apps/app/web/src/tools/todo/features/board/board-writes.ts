import { patchSticky, patchTask } from "./api.ts";
import { withStickyEdit, withTitle } from "./board-logic.ts";
import { dockStore, patchCached, reloadBoard, taskGone } from "./board-stores.ts";

/**
 * Các lệnh sửa của bảng việc (146). Không hiện gì trước khi server trả lời; xong thì vá cache rồi tải lại. Đổi người giữa chừng thì bỏ
 * kết quả (`dropped`). Kết quả lỗi hay chưa rõ luôn tải lại bảng trước khi người dùng thao tác tiếp.
 */

/** Trả `true` khi phiên chủ bảng đã đổi kể từ lúc gọi. */
function session(): () => boolean {
  const epoch = dockStore.epoch();
  return () => dockStore.epoch() !== epoch;
}

export type RenameOutcome = "saved" | "failed" | "gone" | "dropped";

export async function renameTask(taskId: number, title: string): Promise<RenameOutcome> {
  const changed = session();
  const res = await patchTask(taskId, title);
  if (changed()) return "dropped";
  if (res.kind === "ok") {
    await patchCached((board) => withTitle(board, taskId, res.data.title));
    reloadBoard();
    return "saved";
  }
  if (res.kind === "http" && res.status === 404) {
    await taskGone(taskId);
    reloadBoard();
    return "gone";
  }
  reloadBoard();
  return "failed";
}

export type EditStickyOutcome = { readonly kind: "saved" } | { readonly kind: "failed"; readonly code: string } | { readonly kind: "dropped" };

export async function editSticky(stickyId: number, body: { readonly name: string; readonly color: number }): Promise<EditStickyOutcome> {
  const changed = session();
  const res = await patchSticky(stickyId, body);
  if (changed()) return { kind: "dropped" };
  if (res.kind === "ok") {
    await patchCached((board) => withStickyEdit(board, stickyId, res.data.name, res.data.color));
    reloadBoard();
    return { kind: "saved" };
  }
  reloadBoard();
  return { kind: "failed", code: res.kind === "http" ? res.code : "" };
}
