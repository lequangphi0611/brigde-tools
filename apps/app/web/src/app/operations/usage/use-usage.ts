import { useQuery } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { fetchUsage, putThresholds, usageQueryKey, type Thresholds } from "./api.ts";
import { useSaveThresholds } from "../use-save-thresholds.ts";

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

/** Lưu hai mốc rồi tải lại. */
export const useSaveUsageThresholds = () => useSaveThresholds<Thresholds>(usageQueryKey, putThresholds);
