import type { BoardDto, LayoutCommand, Spot, WriteResult } from "./api.ts";
import { isLayoutApplied, isSpotApplied } from "./spot-logic.ts";
import { createStore } from "./store.ts";

export interface Move {
  readonly stickyId: number;
  /** Tên sticky, cho câu lỗi. */
  readonly name: string;
  readonly spot: Spot;
}

/** Một đoạn của hàng: một lệnh đổi kiểu bảng, hoặc các lần dời nằm giữa hai lệnh đó (mỗi sticky giữ chỗ cuối). */
export type QueuedStep =
  | { readonly kind: "layout"; readonly id: number; readonly command: LayoutCommand }
  | { readonly kind: "moves"; readonly moves: ReadonlyMap<number, Move> };

export interface SpotState {
  /** Theo thứ tự gửi; chỉ chứa thứ server chưa xác nhận. */
  readonly steps: readonly QueuedStep[];
}

export const EMPTY_SPOTS: SpotState = { steps: [] };

/** `changed`: bảng đã đổi kiểu ở nơi khác. `dropped`: hàng bị bỏ (đổi người, hay lệnh trước nó lỗi). */
export type LayoutOutcome = "ok" | "changed" | "failed" | "dropped";

export interface SpotIo {
  readonly putSpot: (stickyId: number, spot: Spot) => Promise<WriteResult<unknown>>;
  readonly putLayout: (command: LayoutCommand) => Promise<WriteResult<unknown>>;
  readonly savedSpot: (stickyId: number, spot: Spot) => Promise<void>;
  readonly savedLayout: (command: LayoutCommand) => Promise<void>;
  /** Đọc lại bảng khi mất câu trả lời; `null` = không đọc được. */
  readonly reread: () => Promise<BoardDto | null>;
  /** `gone`: sticky không còn trên server. */
  readonly moveFailed: (move: Move, reason: "failed" | "changed" | "gone") => Promise<void>;
  /** Một lệnh vừa xong (được hay không): tải lại bảng. */
  readonly settled: () => void;
}

/**
 * Hàng lệnh dời và đổi kiểu bảng (159, ADR-0064), theo khuôn `tick-sender.ts`: mỗi sticky tối đa một `PUT` đang chạy, giữ chỗ cuối; sticky
 * khác nhau gửi song song. Lệnh đổi kiểu bảng chờ các lần dời trước nó, lần dời sau nó thì chờ nó. Khác hàng tick: mất câu trả lời thì đọc lại
 * bảng rồi mới quyết là lỗi.
 */
export function createSpotQueue(io: SpotIo) {
  const store = createStore<SpotState>(EMPTY_SPOTS);
  /** Sticky đang có `PUT` chạy. */
  const running = new Set<number>();
  const waiting = new Map<number, (outcome: LayoutOutcome) => void>();
  let sendingLayout = false;
  /** Tăng mỗi lần bỏ hàng: lượt gửi cũ thấy khác thì không làm gì nữa. */
  let epoch = 0;
  let seq = 0;
  /** Lệnh đổi kiểu bảng xếp vào hàng sau cùng. */
  let lastLayout: Promise<LayoutOutcome> | null = null;

  const steps = (): readonly QueuedStep[] => store.get().steps;
  const setSteps = (next: readonly QueuedStep[]): void => store.set({ steps: next });
  const headMoves = (): ReadonlyMap<number, Move> => {
    const head = steps()[0];
    return head?.kind === "moves" ? head.moves : new Map();
  };

  function clear(): void {
    epoch++;
    running.clear();
    sendingLayout = false;
    setSteps([]);
    const dropped = [...waiting.values()];
    waiting.clear();
    for (const resolve of dropped) resolve("dropped");
  }

  /** Gửi những gì ở đầu hàng còn chưa gửi. */
  function pump(): void {
    const head = steps()[0];
    if (head === undefined) return;
    if (head.kind === "layout") {
      if (!sendingLayout) void sendLayout(head.id, head.command);
      return;
    }
    if (head.moves.size === 0) {
      setSteps(steps().slice(1));
      return pump();
    }
    for (const stickyId of head.moves.keys()) if (!running.has(stickyId)) void sendMoves(stickyId);
  }

  async function sendMoves(stickyId: number): Promise<void> {
    running.add(stickyId);
    const mine = epoch;
    for (;;) {
      const move = headMoves().get(stickyId);
      if (move === undefined) break;
      const res = await io.putSpot(stickyId, move.spot);
      if (mine !== epoch) return;
      let reason: "failed" | "changed" | "gone" | null = null;
      if (res.kind === "http") reason = res.code === "layout_changed" ? "changed" : res.status === 404 ? "gone" : "failed";
      else if (res.kind === "unclear") {
        const board = await io.reread();
        if (mine !== epoch) return;
        if (board === null || !isSpotApplied(board, stickyId, move.spot)) reason = board?.layout === "grid" ? "changed" : "failed";
      }
      if (reason === null) {
        await io.savedSpot(stickyId, move.spot);
        if (mine !== epoch) return;
      } else if (reason === "changed") {
        // Bảng đã là lưới ở nơi khác: lần dời nào đang chờ cũng sẽ bị từ chối.
        clear();
        await io.moveFailed(move, reason);
        io.settled();
        return;
      }
      // Đã thả chỗ mới trong lúc gửi: gửi tiếp chỗ đó, kể cả khi lần này lỗi.
      if (reason !== "gone" && headMoves().get(stickyId) !== move) continue;
      const moves = new Map(headMoves());
      moves.delete(stickyId);
      setSteps([{ kind: "moves", moves }, ...steps().slice(1)]);
      if (reason !== null) await io.moveFailed(move, reason);
      if (mine !== epoch) return;
      break;
    }
    running.delete(stickyId);
    io.settled();
    pump();
  }

  async function sendLayout(id: number, command: LayoutCommand): Promise<void> {
    sendingLayout = true;
    const mine = epoch;
    const res = await io.putLayout(command);
    if (mine !== epoch) return;
    let outcome: LayoutOutcome = "ok";
    if (res.kind === "http") outcome = res.code === "layout_changed" ? "changed" : "failed";
    else if (res.kind === "unclear") {
      const board = await io.reread();
      if (mine !== epoch) return;
      // Đang xếp cả bảng mà thấy bảng đã tự do với chỗ khác: tab khác xếp trước.
      if (board === null || !isLayoutApplied(board, command)) outcome = board?.layout === "free" && command.layout === "free" && command.spots ? "changed" : "failed";
    }
    if (outcome === "ok") {
      await io.savedLayout(command);
      if (mine !== epoch) return;
    }
    const resolve = waiting.get(id);
    waiting.delete(id);
    if (outcome === "ok") {
      sendingLayout = false;
      setSteps(steps().slice(1));
    } else clear();
    resolve?.(outcome);
    io.settled();
    pump();
  }

  return {
    subscribe: store.subscribe,
    snapshot: store.get,
    move(move: Move): void {
      const last = steps().at(-1);
      const moves = new Map(last?.kind === "moves" ? last.moves : []);
      moves.set(move.stickyId, move);
      setSteps([...(last?.kind === "moves" ? steps().slice(0, -1) : steps()), { kind: "moves", moves }]);
      pump();
    },
    setLayout(command: LayoutCommand): Promise<LayoutOutcome> {
      const id = ++seq;
      const done = new Promise<LayoutOutcome>((resolve) => waiting.set(id, resolve));
      setSteps([...steps(), { kind: "layout", id, command }]);
      lastLayout = done;
      pump();
      return done;
    },
    /** `null` = không còn lệnh đổi kiểu nào chờ. Không thì lời hứa: các lệnh đang chờ có được lưu hết không. */
    pendingLayout(): Promise<boolean> | null {
      if (lastLayout === null || !steps().some((step) => step.kind === "layout")) return null;
      return lastLayout.then((outcome) => outcome === "ok");
    },
    reset: clear,
  };
}
