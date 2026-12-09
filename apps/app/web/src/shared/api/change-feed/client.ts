import { createFeedCore, type FeedCore } from "./feed-core.ts";
import type { FeedMessage, FeedStatus } from "./types.ts";

export interface FeedHandlers {
  readonly onStatus: (status: FeedStatus) => void;
  readonly onChange: (topics: readonly string[]) => void;
}

export interface FeedConnection {
  readonly reconnect: () => void;
}

export interface SharedWorkerLike {
  readonly port: { postMessage: (m: unknown) => void; onmessage: ((e: { data: unknown }) => void) | null; start: () => void };
  onerror: ((e: unknown) => void) | null;
}

export interface ConnectDeps {
  /** `undefined` khi trình duyệt không có SharedWorker. */
  readonly createWorker: (() => SharedWorkerLike) | undefined;
  /** Luồng dự phòng chạy trong tab (cùng `createFeedCore`). */
  readonly startInTab: (handlers: FeedHandlers) => FeedCore;
  /** Đăng ký gọi khi tab đóng (pagehide) để báo worker bỏ port. */
  readonly onPageHide?: (fn: () => void) => void;
}

/**
 * Nối luồng đẩy: SharedWorker (một kết nối cho mọi tab) khi có; không có hoặc worker lỗi khi tải → cùng code chạy ngay trong tab.
 */
export function createChangeFeedConnection(deps: ConnectDeps, handlers: FeedHandlers): FeedConnection {
  let started = false;
  let inTab: FeedCore | undefined;
  let worker: SharedWorkerLike | undefined;
  const fallback = (): void => {
    if (worker !== undefined) worker.port.onmessage = null; // tránh nhận sự kiện hai lần (worker + tab)
    worker = undefined;
    inTab ??= deps.startInTab(handlers);
  };
  const start = (): void => {
    started = true;
    if (deps.createWorker === undefined) {
      fallback();
      return;
    }
    try {
      const w = deps.createWorker();
      w.port.onmessage = (e) => {
        const m = e.data as FeedMessage;
        if (m.type === "status") handlers.onStatus(m.status);
        else if (m.type === "change") handlers.onChange(m.topics);
      };
      w.onerror = fallback;
      w.port.start();
      worker = w;
      deps.onPageHide?.(() => w.port.postMessage({ type: "bye" }));
    } catch {
      fallback();
    }
  };
  start();
  return {
    reconnect() {
      if (!started) return; // chưa nối: lần nối đầu đã mang cookie hiện tại
      if (worker !== undefined) worker.port.postMessage({ type: "reconnect" });
      else inTab?.reconnect();
    },
  };
}

function startInTab(handlers: FeedHandlers): FeedCore {
  const core = createFeedCore({
    fetch: (...a) => fetch(...a),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    random: Math.random,
    ...handlers,
  });
  core.start();
  return core;
}

export function connectChangeFeed(handlers: FeedHandlers): FeedConnection {
  return createChangeFeedConnection(
    {
      createWorker:
        typeof SharedWorker === "undefined"
          ? undefined
          : () => new SharedWorker(new URL("./change-feed.worker.ts", import.meta.url), { type: "module", name: "bridge-change-feed" }) as unknown as SharedWorkerLike,
      startInTab,
      onPageHide: (fn) => window.addEventListener("pagehide", fn),
    },
    handlers,
  );
}
