import type { TaskDto, WriteResult } from "./api.ts";
import { createStore } from "./store.ts";

export interface TickState {
  /** Ý định cuối của người dùng cho việc đang gửi (id việc → xong?). Hiện ngay, trước khi server trả lời. */
  readonly intents: ReadonlyMap<number, boolean>;
  /** Id sticky → việc của lần tick lỗi gần nhất. */
  readonly errors: ReadonlyMap<number, TickError>;
  /** Id các việc vừa tick, tick sau cùng ở cuối; quên khi không còn lần gửi nào chưa xong. */
  readonly recent: readonly number[];
}

/** Nơi phát lệnh của một lần tick (158): nút "Xong việc gốc", "Hiện lại", hay ô tick. Lỗi hiện ở đó. */
export type TickOrigin = "finish" | "show" | "toggle";

export interface TickError {
  readonly origin: TickOrigin;
  readonly taskId: number;
  readonly title: string;
  /** Trạng thái lần tick đó muốn đặt. */
  readonly done: boolean;
}

export const EMPTY_TICKS: TickState = { intents: new Map(), errors: new Map(), recent: [] };

export interface TickIo {
  readonly put: (taskId: number, done: boolean) => Promise<WriteResult<TaskDto>>;
  /** Đưa trạng thái server vừa trả vào cache bảng. */
  readonly saved: (task: TaskDto) => Promise<void>;
  /** Việc không còn trên server (đã xoá ở nơi khác). */
  readonly gone: (taskId: number, stickyId: number) => Promise<void>;
  /** Server từ chối vì còn việc con chưa xong (157). */
  readonly refused: (title: string) => void;
  /** Hết lượt gửi của một việc: tải lại bảng. */
  readonly settled: () => void;
}

export interface TickTarget {
  readonly taskId: number;
  readonly stickyId: number;
  readonly title: string;
  /** Không ghi = ô tick. */
  readonly origin?: TickOrigin;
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
  /** Nơi phát lệnh của lần bấm sau cùng cho mỗi việc. */
  const origins = new Map<number, TickOrigin>();
  let epoch = 0;

  const intend = (taskId: number, done: boolean | undefined): void => {
    const intents = patch(store.get().intents, taskId, done);
    store.set({ ...store.get(), intents, recent: intents.size === 0 ? [] : store.get().recent });
  };
  const fail = (stickyId: number, error: TickError | undefined): void => store.set({ ...store.get(), errors: patch(store.get().errors, stickyId, error) });
  const unrank = (taskId: number): readonly number[] => store.get().recent.filter((id) => id !== taskId);
  /** Bỏ câu "Hãy tick lại" của việc này (đã bị xoá thì không tick lại được). */
  const forget = (taskId: number): void => {
    for (const [stickyId, error] of store.get().errors) if (error.taskId === taskId) fail(stickyId, undefined);
  };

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
        forget(taskId);
        store.set({ ...store.get(), recent: unrank(taskId) });
        await io.gone(taskId, stickyId);
        if (mine !== epoch) return;
        // Bỏ ý định sau khi bảng đã gỡ việc: số ở menu (196) không về giá trị cũ.
        intend(taskId, undefined);
        break;
      }
      // Người dùng đã đổi ý trong lúc gửi: gửi tiếp ý mới, kể cả khi lần này lỗi.
      if (store.get().intents.get(taskId) !== target) continue;
      if (res.kind !== "ok") store.set({ ...store.get(), recent: unrank(taskId) });
      intend(taskId, undefined);
      if (res.kind === "http" && res.code === "subtasks_open") io.refused(title);
      else if (res.kind !== "ok") fail(stickyId, { taskId, title, done: target, origin: origins.get(taskId) ?? "toggle" });
      break;
    }
    running.delete(taskId);
    io.settled();
  }

  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    set(target: TickTarget, done: boolean): void {
      origins.set(target.taskId, target.origin ?? "toggle");
      const recent = unrank(target.taskId);
      store.set({ ...store.get(), recent: done ? [...recent, target.taskId] : recent });
      intend(target.taskId, done);
      if (!running.has(target.taskId)) void run(target);
    },
    forget,
    reset(): void {
      epoch++;
      running.clear();
      origins.clear();
      store.set(EMPTY_TICKS);
    },
  };
}
