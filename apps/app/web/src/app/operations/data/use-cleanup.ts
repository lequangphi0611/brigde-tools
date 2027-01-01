import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import {
  cleanupPreviewQueryKey,
  cleanupQueryKey,
  fetchCleanup,
  fetchCleanupPreview,
  putCleanup,
  type CleanupChange,
  type CleanupPreviewDto,
  type CleanupSaved,
  type CleanupViewDto,
} from "./cleanup-api.ts";

/** Lúc app đang dọn không có tín hiệu đẩy báo xong lượt, nên khối tự hỏi lại. */
const RUNNING_POLL_MS = 2_000;

/** Cài đặt tự dọn (230) và thao tác ghi. Query riêng với số liệu của trang: hỏi lại không đọc lại cả file DB. */
export function useCleanup() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: cleanupQueryKey,
    networkMode: "always",
    queryFn: async ({ signal }): Promise<CleanupViewDto> => {
      const r = await loadWithTimeout(fetchCleanup, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchInterval: (q) => (q.state.data?.running === true ? RUNNING_POLL_MS : false),
  });

  /** Lưu được thì hiện ngay câu trả lời của server. Bị từ chối hay mất câu trả lời cũng đọc lại: server có thể đã lưu và đang dọn. */
  const save = useCallback(
    async (change: CleanupChange): Promise<CleanupSaved> => {
      try {
        const saved = await putCleanup(change);
        if (saved.kind === "saved") {
          await client.cancelQueries({ queryKey: cleanupQueryKey });
          client.setQueryData(cleanupQueryKey, saved.view);
        }
        return saved;
      } finally {
        void client.invalidateQueries({ queryKey: cleanupQueryKey });
      }
    },
    [client],
  );

  return { query, save };
}

/** Danh sách để xác nhận: chỉ tin bản tải sau khi mở hộp, đóng hộp là bỏ. */
export function useCleanupPreview(days: number) {
  const query = useQuery({
    queryKey: cleanupPreviewQueryKey(days),
    enabled: false,
    gcTime: 0,
    networkMode: "always",
    queryFn: async ({ signal }): Promise<CleanupPreviewDto> => {
      const r = await loadWithTimeout((s) => fetchCleanupPreview(days, s), signal);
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
