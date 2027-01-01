import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { dataQueryKey, fetchData, type DataOverviewDto } from "./api.ts";

/**
 * Mỗi lần đọc phải đọc cả file DB và app đứng trong lúc đó (228), nên query tắt: chỉ tải khi mở trang, bấm "Thử lại", sau một thao tác
 * và khi một board quét bù xong. Không tải lại khi quay lại tab. Giữ cache để lần mở sau mà hỏng vẫn còn số cũ.
 */
export function useData() {
  const query = useQuery({
    queryKey: dataQueryKey,
    enabled: false,
    networkMode: "always",
    queryFn: async ({ signal }): Promise<DataOverviewDto> => {
      const r = await loadWithTimeout(fetchData, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });
  const { refetch } = query;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  return query;
}
