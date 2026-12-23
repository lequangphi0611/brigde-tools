/** Hàng chờ ghi nhanh (145): chỉ chứa việc **chưa có** trên server, theo thứ tự gửi. Thuần. */
export type UnsavedReason = "offline" | "maybe_saved" | "server" | "session" | "forbidden" | "not_found" | "task_limit" | "task_deleted";

export interface PendingTask {
  readonly clientKey: string;
  readonly stickyId: number;
  readonly title: string;
  readonly status: "queued" | "sending" | "unsaved";
  /** Chỉ có nghĩa khi `status = "unsaved"`. */
  readonly reason: UnsavedReason | null;
}

export interface QueueState {
  /** Username của người sở hữu các dòng; `null` = chưa biết. */
  readonly owner: string | null;
  readonly items: readonly PendingTask[];
}

export const EMPTY_QUEUE: QueueState = { owner: null, items: [] };

export type QueueAction =
  | { readonly type: "owner"; readonly owner: string }
  | { readonly type: "signed_out" }
  | { readonly type: "add"; readonly clientKey: string; readonly stickyId: number; readonly title: string }
  | { readonly type: "sending"; readonly clientKey: string }
  | { readonly type: "saved"; readonly clientKeys: ReadonlySet<string> }
  | { readonly type: "failed"; readonly clientKey: string; readonly reason: UnsavedReason }
  | { readonly type: "session_lost" }
  | { readonly type: "retry"; readonly clientKey: string }
  | { readonly type: "discard"; readonly clientKey: string };

const change = (state: QueueState, clientKey: string, patch: Partial<PendingTask>): QueueState =>
  state.items.some((i) => i.clientKey === clientKey) ? { ...state, items: state.items.map((i) => (i.clientKey === clientKey ? { ...i, ...patch } : i)) } : state;

const without = (state: QueueState, drop: (item: PendingTask) => boolean): QueueState => {
  const items = state.items.filter((i) => !drop(i));
  return items.length === state.items.length ? state : { ...state, items };
};

export function queueReducer(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case "owner":
      return state.owner === action.owner ? state : { owner: action.owner, items: [] };
    case "signed_out":
      return EMPTY_QUEUE;
    case "add": {
      const { clientKey, stickyId, title } = action;
      return { ...state, items: [...state.items, { clientKey, stickyId, title, status: "queued", reason: null }] };
    }
    case "sending":
      return change(state, action.clientKey, { status: "sending", reason: null });
    case "saved":
      return without(state, (i) => action.clientKeys.has(i.clientKey));
    case "failed":
      return change(state, action.clientKey, { status: "unsaved", reason: action.reason });
    case "session_lost":
      // Phiên hết: dừng cả hàng, giữ mọi dòng để đúng người đó đăng nhập lại rồi "Thử lại".
      return { ...state, items: state.items.map((i) => (i.status === "unsaved" ? i : { ...i, status: "unsaved", reason: "session" })) };
    case "retry": {
      const item = state.items.find((i) => i.clientKey === action.clientKey && i.status === "unsaved");
      if (item === undefined) return state;
      // Xuống cuối hàng: gửi sau những dòng đang đợi.
      return { ...state, items: [...state.items.filter((i) => i !== item), { ...item, status: "queued", reason: null }] };
    }
    case "discard":
      return without(state, (i) => i.clientKey === action.clientKey && i.status === "unsaved");
  }
}
