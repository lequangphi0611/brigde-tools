import type { FetchResult } from "./get-json.ts";

/** Chu kỳ poll dự phòng (60 giây khi luồng đẩy mở, 30 giây khi không) nằm ở `change-feed/schedule.ts` (052). */
/** Một request quá hạn này tính là lỗi và bị huỷ. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Kết quả một lần tải thành công ở mức query: có dữ liệu hoặc "không có" (404). Lỗi thì query ném. */
export type Loaded<T> = { readonly kind: "ok"; readonly data: T } | { readonly kind: "not_found" };

export type Polled<T> =
  | { readonly state: "loading" }
  | { readonly state: "error" }
  | { readonly state: "not_found" }
  | { readonly state: "ok"; readonly data: T; readonly refreshError: boolean };

/**
 * Gọi `load` với timeout (thuần, không đụng React). Quá hạn hoặc `signal` bên ngoài bị huỷ → `error`,
 * và request bên trong bị huỷ bằng `AbortSignal`. `load` ném cũng là `error`.
 */
export async function loadWithTimeout<T>(
  load: (signal: AbortSignal) => Promise<FetchResult<T>>,
  outer: AbortSignal | undefined,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<FetchResult<T>> {
  const controller = new AbortController();
  const onOuterAbort = (): void => controller.abort();
  if (outer?.aborted) return { kind: "error" };
  outer?.addEventListener("abort", onOuterAbort);
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<FetchResult<T>>((resolve) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      resolve({ kind: "error" });
    }, timeoutMs);
  });
  try {
    return await Promise.race([load(controller.signal), timeout]);
  } catch {
    return { kind: "error" };
  } finally {
    clearTimeout(timeoutId);
    outer?.removeEventListener("abort", onOuterAbort);
  }
}

/**
 * Trạng thái màn hình từ trạng thái query (thuần). `data` là lần tải thành công gần nhất (giữ qua lỗi nền),
 * `failed` là lần tải gần nhất lỗi.
 * - Chưa có dữ liệu: lỗi → `error` (có "Thử lại"), chưa lỗi → `loading`.
 * - 404 luôn thắng → `not_found`; nhưng đang `not_found` mà lần sau lỗi → `error`.
 * - Có dữ liệu mà lần nền lỗi → giữ dữ liệu, `refreshError: true`.
 */
export function toPolled<T>(data: Loaded<T> | undefined, failed: boolean): Polled<T> {
  if (data === undefined) return failed ? { state: "error" } : { state: "loading" };
  if (data.kind === "not_found") return failed ? { state: "error" } : { state: "not_found" };
  return { state: "ok", data: data.data, refreshError: failed };
}
