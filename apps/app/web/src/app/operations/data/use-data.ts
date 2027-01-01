import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { dataQueryKey, fetchData, type DataOverviewDto } from "./api.ts";

/**
 * Mỗi lần đọc phải đọc cả file DB và app đứng trong lúc đó (228), nên query tắt: chỉ tải khi mở trang, bấm "Thử lại" và sau một thao
 * tác. Không tải lại khi quay lại tab. Giữ cache để lần mở sau mà hỏng vẫn còn số cũ.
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

/**
 * Sau một thao tác trên board (gỡ; 018: tạm dừng, quét lại): tải lại trang **một lần** rồi mới nói kết quả, nên bảng và câu đổi cùng lúc.
 * Câu ở lại tới thao tác kế. Khối hiện câu tự đưa focus về tiêu đề của nó.
 */
export function useBoardResult(reload: () => Promise<unknown>) {
  const [result, setResult] = useState<string | null>(null);
  const clear = useCallback(() => setResult(null), []);
  const say = useCallback(
    async (text: string): Promise<void> => {
      await reload();
      setResult(text);
    },
    [reload],
  );
  return { result, say, clear };
}
