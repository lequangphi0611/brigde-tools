import { useQuery } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { useSaveThresholds } from "../use-save-thresholds.ts";
import { fetchSpeed, putSpeedThresholds, speedQueryKey, type SpeedOverviewDto, type SpeedThresholds } from "./api.ts";

/** Không có tín hiệu đẩy: tải lại khi mở trang và khi quay lại tab (mặc định của `query-client`). */
export function useSpeed() {
  return useQuery({
    queryKey: speedQueryKey,
    networkMode: "always",
    refetchOnReconnect: true,
    queryFn: async ({ signal }): Promise<SpeedOverviewDto> => {
      const r = await loadWithTimeout(fetchSpeed, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });
}

/** Lưu bốn ngưỡng rồi tải lại. */
export const useSaveSpeedThresholds = () => useSaveThresholds<SpeedThresholds>(speedQueryKey, putSpeedThresholds);
