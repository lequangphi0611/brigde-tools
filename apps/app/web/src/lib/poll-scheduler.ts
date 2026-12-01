import type { FetchResult } from "../api/client.ts";

export const REFRESH_INTERVAL_MS = 3000;
export const REQUEST_TIMEOUT_MS = 10_000;

export interface PollSchedulerOptions<T> {
  readonly load: (signal: AbortSignal) => Promise<FetchResult<T>>;
  readonly onResult: (result: FetchResult<T>) => void;
  readonly isVisible: () => boolean;
  readonly intervalMs?: number;
  readonly timeoutMs?: number;
}

export interface PollScheduler {
  /** Tải ngay một lần, rồi đặt chu kỳ nếu tab đang hiện. */
  start(): void;
  /** Gọi khi `visibilityState` đổi: hiện lại → tải ngay + đặt chu kỳ; ẩn → dừng chu kỳ. */
  visibilityChanged(): void;
  /** Dọn timer, huỷ request đang bay, bỏ qua kết quả về muộn. */
  dispose(): void;
}

/**
 * Lập lịch tải lại (logic thuần, không đụng React/DOM): chu kỳ chỉ chạy khi tab hiện, không bao giờ hai request cùng lúc,
 * mỗi request có timeout (quá hạn tính là `error`, request bị huỷ bằng `AbortSignal`).
 */
export function createPollScheduler<T>(options: PollSchedulerOptions<T>): PollScheduler {
  const { load, onResult, isVisible, intervalMs = REFRESH_INTERVAL_MS, timeoutMs = REQUEST_TIMEOUT_MS } = options;
  let disposed = false;
  let inFlight = false;
  let interval: ReturnType<typeof setInterval> | undefined;
  let current: AbortController | undefined;

  const tick = async (): Promise<void> => {
    if (inFlight || disposed) return;
    inFlight = true;
    const controller = new AbortController();
    current = controller;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<FetchResult<T>>((resolve) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        resolve({ kind: "error" });
      }, timeoutMs);
    });
    let result: FetchResult<T>;
    try {
      result = await Promise.race([load(controller.signal), timeout]);
    } catch {
      result = { kind: "error" };
    }
    clearTimeout(timeoutId);
    inFlight = false;
    if (current === controller) current = undefined;
    if (!disposed) onResult(result);
  };

  const startInterval = (): void => {
    if (interval === undefined) interval = setInterval(() => void tick(), intervalMs);
  };
  const stopInterval = (): void => {
    if (interval !== undefined) clearInterval(interval);
    interval = undefined;
  };

  return {
    start() {
      void tick();
      if (isVisible()) startInterval();
    },
    visibilityChanged() {
      if (disposed) return;
      if (isVisible()) {
        void tick();
        startInterval();
      } else stopInterval();
    },
    dispose() {
      disposed = true;
      stopInterval();
      current?.abort();
    },
  };
}

/** Hai dữ liệu JSON có cùng nội dung không (để giữ nguyên tham chiếu cũ, tránh render/parse lại). */
export const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

export type Polled<T> =
  | { readonly state: "loading" }
  | { readonly state: "error" }
  | { readonly state: "not_found" }
  | { readonly state: "ok"; readonly data: T; readonly refreshError: boolean };

/**
 * Gộp một kết quả poll vào trạng thái trước (thuần). Dữ liệu JSON không đổi thì trả đúng tham chiếu cũ;
 * lỗi nền khi đã có dữ liệu giữ dữ liệu và bật `refreshError`; `not_found` luôn thắng; lỗi lần đầu là `error`.
 */
export function nextPolled<T>(prev: Polled<T>, result: FetchResult<T>): Polled<T> {
  if (result.kind === "ok") {
    if (prev.state === "ok" && sameJson(prev.data, result.data)) return prev.refreshError ? { state: "ok", data: prev.data, refreshError: false } : prev;
    return { state: "ok", data: result.data, refreshError: false };
  }
  if (result.kind === "not_found") return prev.state === "not_found" ? prev : { state: "not_found" };
  if (prev.state === "ok") return prev.refreshError ? prev : { ...prev, refreshError: true };
  return prev.state === "error" ? prev : { state: "error" };
}
