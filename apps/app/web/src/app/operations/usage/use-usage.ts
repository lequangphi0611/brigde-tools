import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadWithTimeout, REQUEST_TIMEOUT_MS } from "../../../shared/api/polled.ts";
import { fetchUsage, putThresholds, usageQueryKey, type Thresholds, type UsageOverviewDto } from "./api.ts";

/** Số liệu của trang. Không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab (mặc định của `query-client`). */
export function useUsage() {
  return useQuery({
    queryKey: usageQueryKey,
    networkMode: "always",
    refetchOnReconnect: true,
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout(fetchUsage, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });
}

export interface SavedThresholds {
  readonly thresholds: Thresholds;
  /** Các danh sách đang hiện đã theo mốc mới. */
  readonly reranked: boolean;
  /** Lưu được mà tải lại lỗi: giờ của dữ liệu cũ đang hiện; `null` khi tải lại được. */
  readonly staleSince: number | null;
}

/** Lưu hai mốc rồi tải lại. */
export function useSaveThresholds() {
  const client = useQueryClient();
  return useMutation({
    // Mất mạng thì báo lỗi ngay, không để TanStack treo rồi tự gửi lại.
    networkMode: "always",
    mutationFn: async (thresholds: Thresholds): Promise<SavedThresholds> => {
      await putThresholds(thresholds, AbortSignal.timeout(REQUEST_TIMEOUT_MS));
      await client.invalidateQueries({ queryKey: usageQueryKey });
      const state = client.getQueryState<UsageOverviewDto>(usageQueryKey);
      const shown = state?.data?.thresholds;
      const reranked = state?.status === "success" && shown?.startDays === thresholds.startDays && shown.idleDays === thresholds.idleDays;
      return { thresholds, reranked, staleSince: state?.status === "error" ? state.dataUpdatedAt : null };
    },
  });
}
