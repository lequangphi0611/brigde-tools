import { useSyncExternalStore } from "react";
import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";
import { channelKey, type ChannelRef, type SelectedChannel } from "./channel-selection-logic.ts";

/**
 * Lựa chọn đang làm (175 AC-19, D-9; cách gọi 176f AC-15): chỉ trong bộ nhớ của tab, không URL, không storage. Rời trang vẫn còn; tải lại cả trang, đăng xuất
 * hay đổi người thì mất.
 */
export interface SelectionState {
  readonly selected: readonly SelectedChannel[];
  readonly from: string;
  /** `null`: chưa ai sửa, theo "hôm nay" của lần tải danh sách gần nhất. */
  readonly to: string | null;
  /** Chữ trong ô "cách gọi", chưa tách. */
  readonly callNames: string;
  /** Tăng mỗi lần người dùng đổi channel hay ngày: kết quả kiểm của bản cũ không còn hiện. */
  readonly revision: number;
}

export function createSelectionStore() {
  let owner: string | null = null;
  let state: SelectionState = { selected: [], from: "", to: null, callNames: "", revision: 0 };
  const listeners = new Set<() => void>();
  const emit = (next: SelectionState): void => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const change = (patch: Partial<SelectionState>): void => emit({ ...state, ...patch, revision: state.revision + 1 });
  const reset = (): void => change({ selected: [], from: "", to: null, callNames: "" });

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    add(entry: SelectedChannel) {
      if (!state.selected.some((s) => channelKey(s) === channelKey(entry))) change({ selected: [...state.selected, entry] });
    },
    remove(refs: readonly ChannelRef[]) {
      const gone = new Set(refs.map(channelKey));
      const selected = state.selected.filter((s) => !gone.has(channelKey(s)));
      if (selected.length !== state.selected.length) change({ selected });
    },
    setFrom: (from: string) => change({ from }),
    setTo: (to: string) => change({ to }),
    /** Không tăng `revision`: bước kiểm lựa chọn không xét cách gọi. */
    setCallNames: (callNames: string) => emit({ ...state, callNames }),
    /** Chạy lại memo cũ (176f D-15): thay cả lựa chọn. */
    replace: (next: { readonly selected: readonly SelectedChannel[]; readonly from: string; readonly to: string; readonly callNames: string }) => change(next),
    /** Cập nhật tên "lần thấy cuối". Không phải người dùng đổi lựa chọn nên không tăng `revision`. */
    remember(seen: readonly SelectedChannel[]) {
      const changed = seen.some((s, i) => s.name !== state.selected[i]?.name || s.workspaceName !== state.selected[i]?.workspaceName || s.isPrivate !== state.selected[i]?.isPrivate);
      if (changed && seen.length === state.selected.length) emit({ ...state, selected: seen });
    },
    /** Người khác với người đang giữ lựa chọn thì bỏ hết. */
    claim(username: string) {
      if (owner === username) return;
      if (owner !== null) reset();
      owner = username;
    },
    signOut() {
      owner = null;
      reset();
    },
  };
}

export const selectionStore = createSelectionStore();

onSignIn((username) => selectionStore.claim(username));
onSignOut(() => selectionStore.signOut());

export const useSelection = (): SelectionState => useSyncExternalStore(selectionStore.subscribe, selectionStore.get);
