import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { attentionQueryKey, fetchAttention, type AttentionDto } from "./api.ts";
import { ATTENTION_REFRESH_MS, attentionCountQueryKey } from "./use-attention-badge.ts";

/** Tải khi mở trang, khi quay lại tab và mỗi 5 phút. Tải được thì số ở menu lấy theo đúng lần tải này. */
export function useAttention() {
  const client = useQueryClient();
  return useQuery({
    queryKey: attentionQueryKey,
    networkMode: "always",
    refetchOnReconnect: true,
    refetchInterval: ATTENTION_REFRESH_MS,
    queryFn: async ({ signal }): Promise<AttentionDto> => {
      const r = await loadWithTimeout(fetchAttention, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      // Lần hỏi số còn đang bay (gửi trước khi vào trang) không được ghi đè số mới hơn.
      await client.cancelQueries({ queryKey: attentionCountQueryKey });
      client.setQueryData(attentionCountQueryKey, { count: r.data.count, severe: r.data.severe });
      return r.data;
    },
  });
}
