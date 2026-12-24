import type { StickySpot } from "./api.ts";
import { createStore } from "./store.ts";

/** Thứ đã xoá còn lấy lại được từ thanh "Hoàn tác". */
export type Deleted =
  /** `openBelow`: số việc chưa xong trong nhánh đi cùng (157). `inChild`: thứ đã xoá là, hay nằm trong, sticky con (158: lấy lại có thể rơi vào chỗ ẩn). */
  | { readonly kind: "task"; readonly id: number; readonly title: string; readonly openBelow?: number; readonly inChild?: boolean }
  | { readonly kind: "sticky"; readonly id: number; readonly name: string; readonly openCount: number; readonly inChild?: boolean };

/** Thứ vừa lấy lại, chờ bảng có nó rồi đưa focus tới. */
export interface FocusTarget {
  readonly kind: Deleted["kind"];
  readonly id: number;
}

/** Việc gốc của một sticky con đang ẩn (158): "Hiện lại" bỏ tick việc này. `stickyId` là sticky chứa nó. */
export interface HiddenRoot {
  readonly taskId: number;
  readonly stickyId: number;
  readonly title: string;
}

/** `full`: tên đủ, khi `text` có tên đã cắt. */
export type DockMessage =
  | { readonly kind: "restored" | "moved"; readonly text: string; readonly full?: string }
  /** Câu có nút "Hiện lại" (158). */
  | { readonly kind: "child"; readonly text: string; readonly root: HiddenRoot; readonly full?: string }
  /**
   * Lần kéo từ lưới vừa thay cách xếp cũ (159): câu có nút "Lấy lại cách xếp cũ". `gridDone`: lệnh về lưới đã xong, bấm lại chỉ gửi lệnh sang tự
   * do. `failed`: câu đang là câu lỗi.
   */
  | { readonly kind: "replaced"; readonly text: string; readonly spots: readonly StickySpot[]; readonly gridDone: boolean; readonly failed: boolean; readonly full?: string };

/** Câu báo việc vừa làm xong. */
export type DockNotice = DockMessage & { readonly seq: number };

/**
 * Khay thông báo ở đáy bảng (146), giữ ở cấp module như hàng chờ để còn đó khi sang trang khác rồi quay về. Không lưu `localStorage`:
 * tên việc không nằm lại trên máy dùng chung.
 */
export interface DockState {
  /** Lỗi mới nhất của bảng. `boardError`, `undoError`, `notice` không đứng cùng lúc: khay chỉ có một dòng ở trên. */
  readonly boardError: string | null;
  /** Ngăn xếp các lần xoá, mới nhất ở cuối. */
  readonly undo: readonly Deleted[];
  /** Lỗi của lần hoàn tác mục mới nhất. */
  readonly undoError: string | null;
  readonly notice: DockNotice | null;
  /**
   * Vừa lấy lại một lần xoá: "Hoàn tác" thành nút phụ và khoá một nhịp tính từ `at` (ms). Tách khỏi `notice` vì câu báo có thể bị thay ngay
   * sau đó (158).
   */
  readonly afterUndo: { readonly seq: number; readonly at: number } | null;
  readonly focus: FocusTarget | null;
}

export const EMPTY_DOCK: DockState = { boardError: null, undo: [], undoError: null, notice: null, afterUndo: null, focus: null };

const others = (items: readonly Deleted[], item: Deleted): Deleted[] => items.filter((i) => i.kind !== item.kind || i.id !== item.id);

export function createDockStore() {
  const store = createStore<DockState>(EMPTY_DOCK);
  const patch = (next: Partial<DockState>): void => store.set({ ...store.get(), ...next });
  /** Tăng khi bỏ hết (đăng xuất, đổi người): lượt ghi cũ thấy khác thì bỏ kết quả. */
  let epoch = 0;
  let seq = 0;
  const noticeOf = (message: DockMessage): DockNotice => ({ ...message, seq: ++seq });
  /** Tăng mỗi lần câu việc gốc tự mở lại được hiện: lệnh đang chạy thấy khác thì không đè câu đó bằng "Đã chuyển…", "Đã lấy lại…". */
  let reopens = 0;
  /** Thứ tab này đã gửi lệnh xoá (đang gửi hoặc đã xong), khoá `kind:id` → mọi việc, sticky đi cùng (cả nhánh, 157). */
  const removed = new Map<string, ReadonlySet<string>>();
  /** Tăng mỗi lần lối lấy lại hết hiệu lực (đổi kiểu bảng, lần kéo từ lưới khác): câu tới muộn của lần trước không hiện. */
  let layoutToken = 0;
  /** Câu lỗi đang hiện, ở dòng nào cũng vậy: tin tới từ tab khác không được thay. */
  const failing = (): boolean => {
    const { boardError, undoError, notice } = store.get();
    return boardError !== null || undoError !== null || (notice?.kind === "replaced" && notice.failed);
  };
  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    epoch: (): number => epoch,
    /** Lỗi mới, đóng lỗi, hay bắt đầu một lệnh xoá: câu đang có ở dòng trên mất. */
    report: (boardError: string | null): void => patch({ boardError, undoError: null, notice: null, afterUndo: null }),
    /** Thử lại một lệnh sắp xếp: chỉ bỏ lỗi cũ, giữ câu báo. */
    clearError: (): void => {
      if (store.get().boardError !== null) patch({ boardError: null });
    },
    /** Bắt đầu một lệnh đóng, chuyển, hoàn tác (158): bỏ mọi câu lỗi cũ, để câu của lần này hiện được. */
    clearErrors: (): void => {
      const { boardError, undoError } = store.get();
      if (boardError !== null || undoError !== null) patch({ boardError: null, undoError: null });
    },
    /** Câu báo thường: vừa chuyển việc (146), hay việc chưa tick được (157). */
    inform: (text: string): void => patch({ notice: noticeOf({ kind: "moved", text }), boardError: null, undoError: null, afterUndo: null }),
    /** Sticky con đang ẩn (158): câu kèm "Hiện lại". */
    child: (root: HiddenRoot, text: string): void => patch({ notice: noticeOf({ kind: "child", text, root }), boardError: null, undoError: null }),
    /**
     * Sticky con vừa ẩn (158). Có thể do tab khác hay do đọc lại bảng, nên không xoá câu lỗi đang hiện; lệnh của người dùng ở tab này đã tự bỏ
     * lỗi cũ lúc bắt đầu.
     */
    hidden(root: HiddenRoot, text: string): void {
      if (!failing()) patch({ notice: noticeOf({ kind: "child", text, root }) });
    },
    /** Câu "Hiện lại" không còn đúng (việc gốc đã mở lại hay rời bảng). */
    dropChild: (): void => {
      if (store.get().notice?.kind === "child") patch({ notice: null });
    },
    /** Việc gốc tự mở lại (158): thay câu báo thường, không thay câu lỗi. */
    reopened(text: string, full: string): void {
      if (failing()) return;
      reopens++;
      patch({ notice: noticeOf({ kind: "moved", text, full }) });
    },
    reopens: (): number => reopens,
    layoutToken: (): number => layoutToken,
    dropReplaced(): void {
      layoutToken++;
      if (store.get().notice?.kind === "replaced") patch({ notice: null });
    },
    replaced(text: string, spots: readonly StickySpot[], token: number): void {
      if (token === layoutToken) patch({ notice: noticeOf({ kind: "replaced", text, spots, gridDone: false, failed: false }), boardError: null, undoError: null, afterUndo: null });
    },
    replacedFailed: (text: string, spots: readonly StickySpot[], gridDone: boolean): void =>
      patch({ notice: noticeOf({ kind: "replaced", text, spots, gridDone, failed: true }), boardError: null, undoError: null, afterUndo: null }),
    closeNotice: (): void => patch({ notice: null, afterUndo: null }),
    deleted: (item: Deleted): void => patch({ undo: [...others(store.get().undo, item), item], boardError: null, undoError: null, notice: null, afterUndo: null }),
    /** Hoàn tác xong (AC-25): bỏ mục, báo đã lấy lại, xin focus tới thứ vừa lấy. `message` `null` = giữ câu đang có. */
    restored(item: Deleted, message: DockMessage | null): void {
      removed.delete(`${item.kind}:${item.id}`);
      const notice = message === null ? store.get().notice : noticeOf(message);
      patch({ undo: others(store.get().undo, item), undoError: null, boardError: null, notice, afterUndo: { seq: ++seq, at: Date.now() }, focus: { kind: item.kind, id: item.id } });
    },
    removing(item: Deleted, branch?: { readonly taskIds: Iterable<number>; readonly stickyIds: Iterable<number> }): void {
      const covered = [`${item.kind}:${item.id}`, ...[...(branch?.taskIds ?? [])].map((id) => `task:${id}`), ...[...(branch?.stickyIds ?? [])].map((id) => `sticky:${id}`)];
      removed.set(`${item.kind}:${item.id}`, new Set(covered));
    },
    /** Lệnh xoá không thành, hoặc đã hoàn tác. */
    kept: (item: Pick<Deleted, "kind" | "id">): void => void removed.delete(`${item.kind}:${item.id}`),
    removedHere: (taskId: number, stickyId: number): boolean => [...removed.values()].some((c) => c.has(`task:${taskId}`) || c.has(`sticky:${stickyId}`)),
    remove: (item: Deleted): void => patch({ undo: others(store.get().undo, item), undoError: null }),
    undoFailed: (undoError: string): void => patch({ undoError, boardError: null, notice: null, afterUndo: null }),
    requestFocus: (focus: FocusTarget | null): void => patch({ focus }),
    reset(): void {
      epoch++;
      removed.clear();
      store.set(EMPTY_DOCK);
    },
  };
}
