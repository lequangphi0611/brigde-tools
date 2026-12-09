import { createFeedCore, type FeedCore } from "./feed-core.ts";
import type { FeedMessage, FeedStatus } from "./types.ts";

export interface FeedHandlers {
  readonly onStatus: (status: FeedStatus) => void;
  readonly onChange: (topics: readonly string[]) => void;
}

export interface FeedConnection {
  readonly reconnect: () => void;
}

interface SharedWorkerLike {
  readonly port: { postMessage: (m: unknown) => void; onmessage: ((e: { data: unknown }) => void) | null; start: () => void };
  onerror: ((e: unknown) => void) | null;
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

/**
 * Chờ lần tải đầu của trang xong rồi thêm một nhịp trước khi mở luồng: luồng/worker không tranh băng thông với các request đầu,
 * và tab công cụ đo "mạng rảnh" (Playwright `networkidle`) không bị luồng mở sẵn chặn mãi (request script của SharedWorker và luồng
 * SSE không bao giờ kết thúc). Trong khoảng này poll dự phòng (30 giây, trạng thái `connecting`) lo phần cập nhật.
 */
export const START_DELAY_AFTER_LOAD_MS = 1200;

function afterPageLoad(fn: () => void): void {
  const go = (): void => void setTimeout(fn, START_DELAY_AFTER_LOAD_MS);
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

/**
 * Nối luồng đẩy: SharedWorker `bridge-change-feed` (một kết nối cho mọi tab) khi trình duyệt có; không có hoặc worker lỗi
 * khi tải → cùng code chạy ngay trong tab.
 */
export function connectChangeFeed(handlers: FeedHandlers): FeedConnection {
  let started = false;
  let inTab: FeedCore | undefined;
  let worker: SharedWorkerLike | undefined;
  const fallback = (): void => {
    worker = undefined;
    inTab ??= startInTab(handlers);
  };
  const start = (): void => {
    started = true;
    if (typeof SharedWorker === "undefined") {
      fallback();
      return;
    }
    try {
      const w = new SharedWorker(new URL("./change-feed.worker.ts", import.meta.url), { type: "module", name: "bridge-change-feed" }) as unknown as SharedWorkerLike;
      w.port.onmessage = (e) => {
        const m = e.data as FeedMessage;
        if (m.type === "status") handlers.onStatus(m.status);
        else if (m.type === "change") handlers.onChange(m.topics);
      };
      w.onerror = fallback;
      w.port.start();
      worker = w;
    } catch {
      fallback();
    }
  };
  afterPageLoad(start);
  return {
    reconnect() {
      if (!started) return; // chưa nối: lần nối đầu đã mang cookie hiện tại
      if (worker !== undefined) worker.port.postMessage({ type: "reconnect" });
      else inTab?.reconnect();
    },
  };
}
