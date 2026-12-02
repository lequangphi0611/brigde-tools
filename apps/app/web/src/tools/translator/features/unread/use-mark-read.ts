import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateReadState, postMarkAllRead, postMarkRead, postMarkUnread } from "./api.ts";

/** Đánh dấu đã đọc một issue (`upTo` = `lastTranslatedAt` đang hiển thị). Xong thì tải lại chuông, Inbox, trang issue. */
export function useMarkIssueRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ issueId, upTo }: { readonly issueId: string; readonly upTo: string | null }) => postMarkRead(issueId, upTo),
    onSuccess: () => invalidateReadState(client),
  });
}

/** Đánh dấu chưa đọc một issue. */
export function useMarkIssueUnread() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ issueId }: { readonly issueId: string }) => postMarkUnread(issueId),
    onSuccess: () => invalidateReadState(client),
  });
}

/** "Đánh dấu tất cả đã đọc" của chuông (`upTo` = `asOf` của danh sách đang hiển thị). */
export function useMarkAllRead() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (upTo: string) => postMarkAllRead(upTo),
    onSuccess: () => invalidateReadState(client),
  });
  return { markAll: (upTo: string): void => mutation.mutate(upTo), pending: mutation.isPending, failed: mutation.isError };
}
