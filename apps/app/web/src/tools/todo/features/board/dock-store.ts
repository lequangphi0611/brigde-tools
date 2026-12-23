import { createStore } from "./store.ts";

/** Thứ đã xoá còn lấy lại được từ thanh "Hoàn tác". */
export type Deleted =
  | { readonly kind: "task"; readonly id: number; readonly title: string }
  | { readonly kind: "sticky"; readonly id: number; readonly name: string; readonly openCount: number };

/** Thứ vừa lấy lại, chờ bảng có nó rồi đưa focus tới. */
export interface FocusTarget {
  readonly kind: Deleted["kind"];
  readonly id: number;
}

/**
 * Khay thông báo ở đáy bảng (146), giữ ở cấp module như hàng chờ để còn đó khi sang trang khác rồi quay về. Không lưu `localStorage`:
 * tên việc không nằm lại trên máy dùng chung.
 */
export interface DockState {
  /** Lỗi mới nhất của bảng. Không đứng cùng lúc với `undoError`: khay chỉ có một dòng báo lỗi. */
  readonly boardError: string | null;
  /** Ngăn xếp các lần xoá, mới nhất ở cuối. */
  readonly undo: readonly Deleted[];
  /** Lỗi của lần hoàn tác mục mới nhất. */
  readonly undoError: string | null;
  readonly focus: FocusTarget | null;
}

export const EMPTY_DOCK: DockState = { boardError: null, undo: [], undoError: null, focus: null };

const others = (items: readonly Deleted[], item: Deleted): Deleted[] => items.filter((i) => i.kind !== item.kind || i.id !== item.id);

export function createDockStore() {
  const store = createStore<DockState>(EMPTY_DOCK);
  const patch = (next: Partial<DockState>): void => store.set({ ...store.get(), ...next });
  /** Tăng khi bỏ hết (đăng xuất, đổi người): lượt ghi cũ thấy khác thì bỏ kết quả. */
  let epoch = 0;
  /** Thứ tab này đã gửi lệnh xoá (đang gửi hoặc đã xong), dạng `kind:id`. */
  const removed = new Set<string>();
  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    epoch: (): number => epoch,
    report: (boardError: string | null): void => patch({ boardError, undoError: null }),
    deleted: (item: Deleted): void => patch({ undo: [...others(store.get().undo, item), item], boardError: null, undoError: null }),
    removing: (item: Deleted): void => void removed.add(`${item.kind}:${item.id}`),
    /** Lệnh xoá không thành, hoặc đã hoàn tác. */
    kept: (item: Pick<Deleted, "kind" | "id">): void => void removed.delete(`${item.kind}:${item.id}`),
    removedHere: (taskId: number, stickyId: number): boolean => removed.has(`task:${taskId}`) || removed.has(`sticky:${stickyId}`),
    remove: (item: Deleted): void => patch({ undo: others(store.get().undo, item), undoError: null }),
    undoFailed: (undoError: string): void => patch({ undoError, boardError: null }),
    requestFocus: (focus: FocusTarget | null): void => patch({ focus }),
    reset(): void {
      epoch++;
      removed.clear();
      store.set(EMPTY_DOCK);
    },
  };
}
