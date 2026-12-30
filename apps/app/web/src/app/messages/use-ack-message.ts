import { useMutation, useQueryClient } from "@tanstack/react-query";
import { myMessagesQueryKey, postAckMessage, unreadMessagesQueryKey } from "./api.ts";

/** "Đã hiểu": còn đang ghi nhận (`isPending`) tới khi số chưa đọc và danh sách đã tải lại, để nút không bật lại trên tin cũ. */
export function useAckMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: postAckMessage,
    // Mất mạng thì báo lỗi ngay: mặc định TanStack treo lượt ghi, nút khoá mãi.
    networkMode: "always",
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: unreadMessagesQueryKey }), client.invalidateQueries({ queryKey: myMessagesQueryKey })]),
  });
}
