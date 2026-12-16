import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { invalidateAfterInboxPin, putInboxPin } from "./api.ts";

/** Báo cho trang (trả focus, 111): bắt đầu gửi, và xong (đã tải lại danh sách) hay lỗi. */
export interface InboxPinEvents {
  readonly onStart?: (issueId: string) => void;
  readonly onDone?: (issueId: string) => void;
  readonly onFailed?: (issueId: string) => void;
}

/**
 * Ghim / Bỏ ghim một dòng Inbox (111 D-5). Không cập nhật trước: nút giữ trạng thái server; xong thì tải lại Inbox, chuông và trang issue
 * (ghim mới có thể bật Quan tâm) và chờ tải xong rồi mới hết "đang gửi" và báo `onDone`. Callback nằm ở mức mutation nên vẫn chạy khi dòng
 * dựng lại ở khối khác. Bấm lặp khi đang gửi bị bỏ qua bằng cờ đồng bộ (như `use-interest.ts`). Lỗi gắn theo dòng.
 */
export function useInboxPin(issueId: string, events: InboxPinEvents = {}) {
  const client = useQueryClient();
  const sending = useRef(false);
  const latest = useRef(events);
  latest.current = events;
  const mutation = useMutation({
    mutationFn: (pinned: boolean) => putInboxPin(issueId, pinned),
    onSuccess: async () => {
      await invalidateAfterInboxPin(client, issueId);
      latest.current.onDone?.(issueId);
    },
    onError: () => latest.current.onFailed?.(issueId),
    onSettled: () => {
      sending.current = false;
    },
  });
  const toggle = (pinned: boolean): void => {
    if (sending.current) return;
    sending.current = true;
    latest.current.onStart?.(issueId);
    mutation.mutate(pinned);
  };
  return {
    toggle,
    pending: mutation.isPending,
    /** Lần gửi cuối lỗi và không còn đang gửi; `next` = giá trị đã gửi (chọn câu lỗi). */
    failed: mutation.isError && !mutation.isPending ? { next: mutation.variables ?? true } : null,
  };
}
