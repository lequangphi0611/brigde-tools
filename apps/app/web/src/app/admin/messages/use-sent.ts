import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useEffect } from "react";
import { myMessagesQueryKey, unreadMessagesQueryKey } from "../../messages/index.ts";
import { fetchRecipients, fetchSent, recipientsQueryKey, sentQueryKey, type SentMessageDto, type SentPageDto } from "./api.ts";

/** Mục Đã gửi: 50 tin một trang, tải thêm bằng id tin cuối. */
export function useSent() {
  return useInfiniteQuery({
    queryKey: sentQueryKey,
    networkMode: "always",
    refetchOnReconnect: true,
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam, signal }): Promise<SentPageDto> => {
      const r = await fetchSent(pageParam, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    getNextPageParam: (last) => (last.hasMore ? last.messages.at(-1)?.id : undefined),
  });
}

/** Ai đã đọc: tải mới mỗi lần mở hộp, và làm mới số trong danh sách. */
export function useRecipients(id: number) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: recipientsQueryKey(id),
    networkMode: "always",
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const r = await fetchRecipients(id, signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
  });
  useEffect(() => {
    if (query.data !== undefined) void client.invalidateQueries({ queryKey: sentQueryKey });
  }, [query.data, client]);
  return query;
}

/** Sau khi thu hồi: đổi hàng theo response rồi vẫn đọc lại; admin cũng nhận tin thì thanh của họ mất ngay. */
export function useApplyRecalled() {
  const client = useQueryClient();
  return (message: SentMessageDto): void => {
    client.setQueryData<InfiniteData<SentPageDto>>(sentQueryKey, (data) =>
      data && { ...data, pages: data.pages.map((p) => ({ ...p, messages: p.messages.map((m) => (m.id === message.id ? message : m)) })) },
    );
    for (const queryKey of [sentQueryKey, unreadMessagesQueryKey, myMessagesQueryKey]) void client.invalidateQueries({ queryKey });
  };
}
