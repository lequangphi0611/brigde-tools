import { useCallback, useEffect, useRef, useState } from "react";
import type { FetchResult } from "../api/client.ts";

export const REFRESH_INTERVAL_MS = 3000;

export type Polled<T> =
  | { readonly state: "loading" }
  | { readonly state: "error" }
  | { readonly state: "not_found" }
  | { readonly state: "ok"; readonly data: T; readonly refreshError: boolean };

/**
 * Tải `load` lần đầu rồi tải lại mỗi 3 giây khi tab hiện; dừng khi tab ẩn, chạy lại (tải ngay) khi hiện lại.
 * Lần đầu lỗi: `error` (có `retry`). Lần nền lỗi khi đã có dữ liệu: giữ dữ liệu, `refreshError`. Nền 404: `not_found`.
 */
export function usePolled<T>(key: string, load: () => Promise<FetchResult<T>>): { value: Polled<T>; retry: () => void } {
  const [value, setValue] = useState<Polled<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let inFlight = false;
    setValue({ state: "loading" });

    const tick = async (): Promise<void> => {
      if (inFlight) return;
      inFlight = true;
      const r = await loadRef.current();
      inFlight = false;
      if (cancelled) return;
      setValue((prev) => {
        if (r.kind === "ok") return { state: "ok", data: r.data, refreshError: false };
        if (r.kind === "not_found") return { state: "not_found" };
        return prev.state === "ok" ? { ...prev, refreshError: true } : { state: "error" };
      });
    };
    const start = (): void => {
      if (timer === undefined) timer = setInterval(() => void tick(), REFRESH_INTERVAL_MS);
    };
    const stop = (): void => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const onVisibility = (): void => {
      if (document.visibilityState === "visible") {
        void tick();
        start();
      } else stop();
    };

    void tick();
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { value, retry };
}
