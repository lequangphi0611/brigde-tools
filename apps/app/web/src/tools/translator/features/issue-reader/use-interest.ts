import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import type { Loaded } from "../../../../shared/api/polled.ts";
import { invalidateBell } from "../unread/index.ts";
import { issuePageQueryKey, putInterest, type IssuePageDto } from "./api.ts";

/**
 * Quan tâm / Bỏ quan tâm (106). Không cập nhật trước: nút giữ trạng thái server tới khi có response; xong thì đặt `interest` của trang
 * issue từ response (`setQueryData`, ngoại lệ có tên ở `web/CLAUDE.md`) rồi vẫn tải lại trang issue và chuông. Bấm lặp khi đang gửi bị bỏ qua bằng cờ
 * đồng bộ (TanStack báo `isPending` trễ một nhịp). Gắn theo `issueId`: nơi dùng đặt `key={issueId}` để lỗi không theo sang issue khác.
 */
export function useInterest(issueId: string) {
  const client = useQueryClient();
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: (interested: boolean) => putInterest(issueId, interested),
    onSuccess: (interest) => {
      client.setQueryData<Loaded<IssuePageDto>>(issuePageQueryKey(issueId), (old) => (old?.kind === "ok" ? { kind: "ok", data: { ...old.data, interest } } : old));
      // Một GET trang issue bắt đầu trước PUT có thể về sau và ghi đè giá trị cũ: vẫn invalidate (rẻ, cùng phần tử nút).
      void client.invalidateQueries({ queryKey: issuePageQueryKey(issueId), exact: true });
      void invalidateBell(client);
    },
    onSettled: () => {
      sending.current = false;
    },
  });
  const toggle = (interested: boolean): void => {
    if (sending.current) return;
    sending.current = true;
    mutation.mutate(interested);
  };
  return { toggle, pending: mutation.isPending, failed: mutation.isError && !mutation.isPending };
}
