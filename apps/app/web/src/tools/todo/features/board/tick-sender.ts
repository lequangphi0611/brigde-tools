import type { TaskDto, WriteResult } from "./api.ts";
import { createStore } from "./store.ts";

export interface TickState {
  /** Ý định cuối của người dùng cho việc đang gửi (id việc → xong?). Hiện ngay, trước khi server trả lời. */
  readonly intents: ReadonlyMap<number, boolean>;
  /** Id sticky → tên việc của lần tick lỗi gần nhất. */
  readonly errors: ReadonlyMap<number, string>;
}

export const EMPTY_TICKS: TickState = { intents: new Map(), errors: new Map() };

export interface TickIo {
  readonly put: (taskId: number, done: boolean) => Promise<WriteResult<TaskDto>>;
  /** Đưa trạng thái server vừa trả vào cache bảng. */
  readonly saved: (task: TaskDto) => Promise<void>;
  /** Việc không còn trên server (đã xoá ở nơi khác). */
  readonly gone: (taskId: number) => Promise<void>;
  /** Hết lượt gửi của một việc: tải lại bảng. */
  readonly settled: () => void;
}

export interface TickTarget {
  readonly taskId: number;
  readonly stickyId: number;
  readonly title: string;
}

const patch = <V>(map: ReadonlyMap<number, V>, key: number, value: V | undefined): ReadonlyMap<number, V> => {
  const next = new Map(map);
  if (value === undefined) next.delete(key);
  else next.set(key, value);
  return next;
};

/** Tick: mỗi việc tối đa một `PUT` đang chạy, giữ ý định cuối và gửi tiếp nếu khác; tránh hai `PUT` tới server ngược thứ tự. */
export function createTickQueue(io: TickIo) {
  const store = createStore<TickState>(EMPTY_TICKS);
  const running = new Set<number>();
  let epoch = 0;

  const intend = (taskId: number, done: boolean | undefined): void => store.set({ ...store.get(), intents: patch(store.get().intents, taskId, done) });
  const fail = (stickyId: number, title: string | undefined): void => store.set({ ...store.get(), errors: patch(store.get().errors, stickyId, title) });

  async function run({ taskId, stickyId, title }: TickTarget): Promise<void> {
    running.add(taskId);
    const mine = epoch;
    for (;;) {
      const target = store.get().intents.get(taskId);
      if (target === undefined) break;
      const res = await io.put(taskId, target);
      if (mine !== epoch) return;
      if (res.kind === "ok") {
        await io.saved(res.data);
        if (mine !== epoch) return;
        fail(stickyId, undefined);
      } else if (res.kind === "http" && res.status === 404) {
        intend(taskId, undefined);
        await io.gone(taskId);
        if (mine !== epoch) return;
        break;
      }
      // Người dùng đã đổi ý trong lúc gửi: gửi tiếp ý mới, kể cả khi lần này lỗi.
      if (store.get().intents.get(taskId) !== target) continue;
      intend(taskId, undefined);
      if (res.kind !== "ok") fail(stickyId, title);
      break;
    }
    running.delete(taskId);
    io.settled();
  }

  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    set(target: TickTarget, done: boolean): void {
      intend(target.taskId, done);
      if (!running.has(target.taskId)) void run(target);
    },
    reset(): void {
      epoch++;
      running.clear();
      store.set(EMPTY_TICKS);
    },
  };
}
