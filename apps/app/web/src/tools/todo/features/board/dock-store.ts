import { createStore } from "./store.ts";

/** Khay thông báo ở đáy bảng (146), giữ ở cấp module như hàng chờ để còn đó khi sang trang khác rồi quay về. */
export interface DockState {
  /** Lỗi mới nhất của bảng. */
  readonly boardError: string | null;
}

export const EMPTY_DOCK: DockState = { boardError: null };

export function createDockStore() {
  const store = createStore<DockState>(EMPTY_DOCK);
  /** Tăng khi bỏ hết (đăng xuất, đổi người): lượt ghi cũ thấy khác thì bỏ kết quả. */
  let epoch = 0;
  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    epoch: (): number => epoch,
    report(boardError: string | null): void {
      store.set({ ...store.get(), boardError });
    },
    reset(): void {
      epoch++;
      store.set(EMPTY_DOCK);
    },
  };
}
