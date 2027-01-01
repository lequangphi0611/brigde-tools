import type { QueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { attentionQueryKey, fetchAttention, type AttentionDto } from "./api.ts";
import { ATTENTION_REFRESH_MS, attentionCountQueryKey } from "./count-query.ts";

/** Câu hỏi của trang. Tải được thì số ở menu lấy theo đúng lần tải này. */
export const attentionPageQuery = (client: QueryClient) => ({
  queryKey: attentionQueryKey,
  networkMode: "always" as const,
  refetchOnReconnect: true,
  refetchInterval: ATTENTION_REFRESH_MS,
  queryFn: async ({ signal }: { readonly signal: AbortSignal }): Promise<AttentionDto> => {
    const r = await loadWithTimeout(fetchAttention, signal);
    if (r.kind !== "ok") throw new Error("load failed");
    // Lần hỏi số còn đang bay (gửi trước khi vào trang) không được ghi đè số mới hơn.
    await client.cancelQueries({ queryKey: attentionCountQueryKey });
    client.setQueryData(attentionCountQueryKey, { count: r.data.count, severe: r.data.severe });
    return r.data;
  },
});
