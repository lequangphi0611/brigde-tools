import type { BoardDto, TaskDto, WriteResult } from "./api.ts";
import { EMPTY_QUEUE, queueReducer, type PendingTask, type QueueAction, type QueueState, type UnsavedReason } from "./quick-add-queue.ts";
import { createStore } from "./store.ts";

export interface QuickAddIo {
  readonly post: (item: PendingTask) => Promise<WriteResult<TaskDto>>;
  /** Đưa việc vừa lưu vào cache bảng (huỷ lượt đọc đang chạy trước) rồi tải lại. */
  readonly saved: (stickyId: number, task: TaskDto) => Promise<void>;
  /** Đọc lại bảng sau kết quả "chưa rõ"; `null` = không đọc được. */
  readonly reread: () => Promise<BoardDto | null>;
}

/** Lý do của một câu trả lời lỗi rõ ràng. */
export function reasonOfStatus(status: number, code: string): UnsavedReason {
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409 && code === "task_limit") return "task_limit";
  return "server";
}

export const hasClientKey = (board: BoardDto, clientKey: string): boolean => board.stickies.some((s) => s.tasks.some((t) => t.clientKey === clientKey));

/** Hàng chờ chung cho cả bảng, gửi tuần tự để giữ thứ tự; một dòng lỗi không chặn dòng sau. */
export function createQuickAddQueue(io: QuickAddIo) {
  const store = createStore<QueueState>(EMPTY_QUEUE);
  const dispatch = (action: QueueAction): void => store.set(queueReducer(store.get(), action));
  /** Tăng khi bỏ cả hàng (đăng xuất, đổi người): lượt gửi cũ thấy khác thì dừng, không đụng hàng mới. */
  let epoch = 0;
  let running = false;

  async function sendOne(item: PendingTask, mine: number): Promise<void> {
    const res = await io.post(item);
    if (mine !== epoch) return;
    const done = (): void => dispatch({ type: "saved", clientKeys: new Set([item.clientKey]) });
    if (res.kind === "ok") {
      await io.saved(item.stickyId, res.data);
      if (mine === epoch) done();
    } else if (res.kind === "unclear") {
      const board = await io.reread();
      if (mine !== epoch) return;
      if (board !== null && hasClientKey(board, item.clientKey)) done();
      else dispatch({ type: "failed", clientKey: item.clientKey, reason: board === null ? "maybe_saved" : "offline" });
    } else {
      const reason = reasonOfStatus(res.status, res.code);
      dispatch(reason === "session" ? { type: "session_lost" } : { type: "failed", clientKey: item.clientKey, reason });
    }
  }

  async function pump(): Promise<void> {
    if (running) return;
    running = true;
    const mine = epoch;
    while (mine === epoch) {
      const item = store.get().items.find((i) => i.status === "queued");
      if (item === undefined) break;
      dispatch({ type: "sending", clientKey: item.clientKey });
      try {
        await sendOne(item, mine);
      } catch {
        if (mine === epoch) dispatch({ type: "failed", clientKey: item.clientKey, reason: "server" });
      }
    }
    if (mine === epoch) running = false;
  }

  const drop = (action: QueueAction): void => {
    const before = store.get().owner;
    const next = queueReducer(store.get(), action);
    if (next.owner !== before) {
      epoch++;
      running = false;
    }
    store.set(next);
  };

  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    setOwner: (owner: string): void => drop({ type: "owner", owner }),
    signOut: (): void => drop({ type: "signed_out" }),
    add(clientKey: string, stickyId: number, title: string): void {
      dispatch({ type: "add", clientKey, stickyId, title });
      void pump();
    },
    retry(clientKey: string): void {
      dispatch({ type: "retry", clientKey });
      void pump();
    },
    discard: (clientKey: string): void => dispatch({ type: "discard", clientKey }),
    /** Dòng đã thấy trên bảng của server thì không còn là dòng chờ. */
    reconcile: (clientKeys: ReadonlySet<string>): void => dispatch({ type: "saved", clientKeys }),
  };
}
