import { backoffMs } from "./schedule.ts";
import { createSseParser, parseChangeTopics } from "./sse.ts";
import type { FeedStatus } from "./types.ts";

/** Server gửi ping mỗi 25 giây; im lặng quá mức này coi như luồng chết và nối lại. */
export const IDLE_TIMEOUT_MS = 70_000;
/** Chờ server trả header tối đa bấy lâu; quá thì thành `closed` để các query tự đọc lại, không kẹt ở `connecting` (196). */
export const CONNECT_TIMEOUT_MS = 10_000;
export const EVENTS_URL = "/api/events";

export interface FeedCoreDeps {
  readonly fetch: typeof fetch;
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  readonly random: () => number;
  readonly onStatus: (status: FeedStatus) => void;
  readonly onChange: (topics: readonly string[]) => void;
}

export interface FeedCore {
  readonly status: () => FeedStatus;
  /** Bắt đầu nối (không làm gì nếu đã chạy). */
  readonly start: () => void;
  /** Nối lại ngay (kể cả khi đang `unauthenticated`): cookie phiên mới. */
  readonly reconnect: () => void;
}

/**
 * Vòng nối luồng `GET /api/events` bằng `fetch` + đọc stream (D-7: phân biệt 401/403/503 với lỗi mạng).
 * Chạy y hệt trong SharedWorker hay trong tab (dự phòng). 401/403 dừng tới `reconnect`; lỗi khác nối lại có backoff.
 */
export function createFeedCore(deps: FeedCoreDeps): FeedCore {
  let status: FeedStatus = "connecting";
  let started = false;
  let generation = 0;
  let attempt = 0;
  let retryTimer: unknown;
  let controller: AbortController | undefined;

  const setStatus = (next: FeedStatus): void => {
    if (next === status) return;
    status = next;
    deps.onStatus(next);
  };

  async function open(mine: number): Promise<void> {
    const ctl = new AbortController();
    controller = ctl;
    let idle: unknown;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const arm = (ms = IDLE_TIMEOUT_MS): void => {
      if (idle !== undefined) deps.clearTimeout(idle);
      idle = deps.setTimeout(() => {
        ctl.abort();
        void reader?.cancel().catch(() => {});
      }, ms);
    };
    try {
      arm(CONNECT_TIMEOUT_MS);
      const res = await deps.fetch(EVENTS_URL, { signal: ctl.signal, headers: { accept: "text/event-stream" }, cache: "no-store", credentials: "same-origin" });
      if (mine !== generation) return;
      if (res.status === 401 || res.status === 403) {
        setStatus("unauthenticated");
        return;
      }
      if (!res.ok || res.body === null) throw new Error(`events ${res.status}`);
      attempt = 0;
      setStatus("open");
      arm();
      const parser = createSseParser((e) => {
        if (e.event !== "change") return;
        const topics = parseChangeTopics(e.data);
        if (topics.length > 0) deps.onChange(topics);
      });
      reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (mine !== generation || done) break;
        arm();
        parser.push(decoder.decode(value, { stream: true }));
      }
    } catch {
      // lỗi mạng, huỷ do idle hoặc do `reconnect`: xử lý bên dưới
    } finally {
      if (idle !== undefined) deps.clearTimeout(idle);
    }
    if (mine !== generation) return;
    setStatus("closed");
    const delay = backoffMs(attempt++, deps.random);
    retryTimer = deps.setTimeout(() => {
      if (mine === generation) connect(false);
    }, delay);
  }

  function connect(manual: boolean): void {
    const mine = ++generation;
    controller?.abort();
    if (retryTimer !== undefined) deps.clearTimeout(retryTimer);
    retryTimer = undefined;
    // Đang chờ nối lại (closed): không nháy sang connecting mỗi lần thử.
    if (manual || status !== "closed") setStatus("connecting");
    void open(mine);
  }

  return {
    status: () => status,
    start() {
      if (started) return;
      started = true;
      connect(true);
    },
    reconnect() {
      started = true;
      attempt = 0;
      connect(true);
    },
  };
}
