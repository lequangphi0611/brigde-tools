import { useCallback, useEffect, useRef, useState } from "react";
import type { FetchResult } from "../api/client.ts";
import { createPollScheduler, sameJson } from "./poll-scheduler.ts";

export { REFRESH_INTERVAL_MS } from "./poll-scheduler.ts";

export type Polled<T> =
  | { readonly state: "loading" }
  | { readonly state: "error" }
  | { readonly state: "not_found" }
  | { readonly state: "ok"; readonly data: T; readonly refreshError: boolean };

/**
 * Hook mỏng quanh `createPollScheduler` (logic lập lịch, timeout, visibility ở đó và có unit test).
 * Lần đầu lỗi: `error` (có `retry`). Lần nền lỗi khi đã có dữ liệu: giữ dữ liệu, `refreshError`. Nền 404: `not_found`.
 * Dữ liệu JSON không đổi thì giữ nguyên tham chiếu cũ (không render lại).
 */
export function usePolled<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<FetchResult<T>>,
): { value: Polled<T>; retry: () => void } {
  const [value, setValue] = useState<Polled<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    setValue({ state: "loading" });
    const scheduler = createPollScheduler<T>({
      load: (signal) => loadRef.current(signal),
      isVisible: () => document.visibilityState === "visible",
      onResult: (r) =>
        setValue((prev) => {
          if (r.kind === "ok") {
            return prev.state === "ok" && !prev.refreshError && sameJson(prev.data, r.data)
              ? prev
              : { state: "ok", data: prev.state === "ok" && sameJson(prev.data, r.data) ? prev.data : r.data, refreshError: false };
          }
          if (r.kind === "not_found") return prev.state === "not_found" ? prev : { state: "not_found" };
          return prev.state === "ok" ? (prev.refreshError ? prev : { ...prev, refreshError: true }) : prev.state === "error" ? prev : { state: "error" };
        }),
    });
    const onVisibility = (): void => scheduler.visibilityChanged();
    scheduler.start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      scheduler.dispose();
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { value, retry };
}
