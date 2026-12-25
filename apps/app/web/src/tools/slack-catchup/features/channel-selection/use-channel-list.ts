import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { channelsQueryKey, fetchChannels } from "./api.ts";
import type { ChannelList } from "./channel-selection-logic.ts";

/**
 * Danh sách channel (`GET …/channels`). Mỗi lần đọc là một lượt hỏi Slack, nên query **tắt**: chỉ tải khi mở trang và khi bấm "Tải lại" /
 * "Thử lại"; focus cửa sổ và luồng đẩy không tải lại. `gcTime: 0`: quay lại trang là hỏi mới. Tải lại lỗi thì `data` cũ còn nguyên.
 * Danh sách (có tên channel riêng tư) gắn với tài khoản: đổi phiên là key khác, không thấy bản của người trước.
 */
export function useChannelList(username: string | null) {
  const query = useQuery({
    queryKey: [...channelsQueryKey, username],
    queryFn: async ({ signal }): Promise<ChannelList> => {
      const r = await fetchChannels(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const { refetch } = query;
  // `refetch` không đổi khi key đổi: phải theo `username` để tài khoản mới được tải.
  useEffect(() => {
    void refetch({ cancelRefetch: false });
  }, [refetch, username]);
  return query;
}
