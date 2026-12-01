import { useCallback, useEffect, useRef, useState } from "react";
import type { FetchResult } from "../api/client.ts";
import { createPollScheduler, nextPolled, type Polled } from "./poll-scheduler.ts";

export { REFRESH_INTERVAL_MS } from "./poll-scheduler.ts";
export type { Polled } from "./poll-scheduler.ts";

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
        setValue((prev) => nextPolled(prev, r)),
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
