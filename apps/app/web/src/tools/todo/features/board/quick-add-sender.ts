import type { BoardDto, TaskDto, WriteResult } from "./api.ts";
import { EMPTY_QUEUE, queueReducer, type PendingTask, type QueueAction, type QueueState, type UnsavedReason } from "./quick-add-queue.ts";
import { createStore } from "./store.ts";

export interface QuickAddIo {
  readonly post: (item: PendingTask) => Promise<WriteResult<TaskDto>>;
  /** Đưa việc vừa lưu vào cache bảng (huỷ lượt đọc đang chạy trước). Không tải lại: hàng cạn mới tải một lần. */
  readonly saved: (task: TaskDto) => Promise<void>;
  /** Đọc lại bảng sau kết quả "chưa rõ" để đối chiếu khoá, **không** ghi vào cache; `null` = không đọc được. */
  readonly reread: (signal: AbortSignal) => Promise<BoardDto | null>;
  /** Tải lại bảng trong cache. */
  readonly reload: () => void;
}

/** Lý do của một câu trả lời lỗi rõ ràng. */
export function reasonOfStatus(status: number, code: string): UnsavedReason {
  if (status === 401) return "session";
  if (status === 403 && code === "forbidden") return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409 && code === "task_limit") return "task_limit";
  if (status === 409 && code === "task_deleted") return "task_deleted";
  return "server";
}

const taskWithKey = (board: BoardDto, clientKey: string): TaskDto | undefined => board.stickies.flatMap((s) => s.tasks).find((t) => t.clientKey === clientKey);

/** Hàng chờ chung cho cả bảng, gửi tuần tự để giữ thứ tự; một dòng lỗi không chặn dòng sau. */
export function createQuickAddQueue(io: QuickAddIo) {
  const store = createStore<QueueState>(EMPTY_QUEUE);
  const dispatch = (action: QueueAction): void => store.set(queueReducer(store.get(), action));
  /** Tăng khi bỏ cả hàng (đăng xuất, đổi người): lượt gửi cũ thấy khác thì dừng, không đụng hàng mới. */
  let epoch = 0;
  let running = false;
  /** Có việc vừa lưu mà bảng chưa được đọc lại. */
  let dirty = false;
  /** Huỷ lượt đọc lại bảng của hàng đã bỏ. */
  let abort = new AbortController();

  async function sendOne(item: PendingTask, mine: number): Promise<void> {
    const res = await io.post(item);
    if (mine !== epoch) return;
    const done = (): void => {
      dirty = true;
      dispatch({ type: "saved", clientKeys: new Set([item.clientKey]) });
    };
    if (res.kind === "ok") {
      await io.saved(res.data);
      if (mine === epoch) done();
    } else if (res.kind === "unclear") {
      const board = await io.reread(abort.signal);
      if (mine !== epoch) return;
      const found = board === null ? undefined : taskWithKey(board, item.clientKey);
      if (found === undefined) dispatch({ type: "failed", clientKey: item.clientKey, reason: board === null ? "maybe_saved" : "offline" });
      else {
        // Chỉ vá đúng việc này: ảnh chụp cả bảng có thể cũ hơn các lần ghi khác.
        await io.saved(found);
        if (mine !== epoch) return;
        done();
      }
      io.reload();
      dirty = false;
    } else {
      const reason = reasonOfStatus(res.status, res.code);
      dispatch(reason === "session" ? { type: "session_lost" } : { type: "failed", clientKey: item.clientKey, reason });
      // Sticky hay việc đã bị xoá ở nơi khác: bảng đang hiện đã cũ.
      if (reason === "not_found" || reason === "task_deleted") io.reload();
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
    if (mine !== epoch) return;
    running = false;
    if (dirty) {
      dirty = false;
      io.reload();
    }
  }

  const drop = (action: QueueAction): void => {
    const before = store.get().owner;
    const next = queueReducer(store.get(), action);
    if (next.owner !== before) {
      epoch++;
      running = false;
      dirty = false;
      abort.abort();
      abort = new AbortController();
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
    /** Thử lại lần lượt theo thứ tự đã nêu (thứ tự đang hiện): mỗi dòng xuống cuối hàng nên giữ được thứ tự. */
    retryAll(clientKeys: readonly string[]): void {
      for (const clientKey of clientKeys) dispatch({ type: "retry", clientKey });
      void pump();
    },
    discard: (clientKey: string): void => dispatch({ type: "discard", clientKey }),
    /** Dòng đã thấy trên bảng của server thì không còn là dòng chờ. */
    reconcile: (clientKeys: ReadonlySet<string>): void => dispatch({ type: "saved", clientKeys }),
  };
}
