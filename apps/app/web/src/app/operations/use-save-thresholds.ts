import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { REQUEST_TIMEOUT_MS } from "../../shared/api/polled.ts";

export interface SavedThresholds<T> {
  readonly thresholds: T;
  /** Số liệu đang hiện đã theo ngưỡng mới. */
  readonly applied: boolean;
  /** Lưu được mà tải lại lỗi: giờ của dữ liệu cũ đang hiện; `null` khi tải lại được. */
  readonly staleSince: number | null;
}

/** Lưu ngưỡng của một trang Vận hành rồi tải lại số liệu của trang đó (224, 226). */
export function useSaveThresholds<T extends object>(queryKey: QueryKey, put: (thresholds: T, signal: AbortSignal) => Promise<void>) {
  const client = useQueryClient();
  return useMutation({
    // Mất mạng thì báo lỗi ngay, không để TanStack treo rồi tự gửi lại.
    networkMode: "always",
    mutationFn: async (thresholds: T): Promise<SavedThresholds<T>> => {
      await put(thresholds, AbortSignal.timeout(REQUEST_TIMEOUT_MS));
      await client.invalidateQueries({ queryKey });
      const state = client.getQueryState<{ readonly thresholds: T }>(queryKey);
      const shown = state?.data?.thresholds;
      const applied = state?.status === "success" && shown !== undefined && (Object.keys(thresholds) as (keyof T)[]).every((key) => shown[key] === thresholds[key]);
      return { thresholds, applied, staleSince: state?.status === "error" ? state.dataUpdatedAt : null };
    },
  });
}
