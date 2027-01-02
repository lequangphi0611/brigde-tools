import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePolledQuery } from "../../shared/api/use-polled-query.ts";
import { fetchMyMessages, myMessagesQueryKey, putSeenMessages, unreadMessagesQueryKey } from "./api.ts";
import { newIdsAfter, seenChunks, unseenInfoIds } from "./message-logic.ts";

const subscribeVisibility = (onChange: () => void): (() => void) => {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
};

/**
 * Danh sách của trang Tin nhắn. Mỗi khi danh sách có tin Thông tin chưa đọc mà tab đang hiện thì gọi `seen` (chia lượt 200); lỗi thì gửi lại
 * ở lượt tải danh sách kế hoặc khi tab hiện lại. `newIds`: các tin mang nhãn "Mới" tới khi rời trang.
 */
export function useMyMessages() {
  const client = useQueryClient();
  const polled = usePolledQuery(myMessagesQueryKey, fetchMyMessages);
  const { value, retry, updatedAt } = polled;
  const messages = value.state === "ok" ? value.data : null;
  const visible = useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "visible");

  const [newIds, setNewIds] = useState<ReadonlySet<number>>(new Set());
  const nextNewIds = messages ? newIdsAfter(newIds, messages) : newIds;
  if (nextNewIds !== newIds) setNewIds(nextNewIds);

  const sent = useRef(new Set<number>());
  const { mutate } = useMutation({
    mutationFn: putSeenMessages,
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: unreadMessagesQueryKey }), client.invalidateQueries({ queryKey: myMessagesQueryKey })]),
    onError: (_error, ids) => ids.forEach((id) => sent.current.delete(id)),
  });
  useEffect(() => {
    if (!visible || !messages) return;
    for (const chunk of seenChunks(unseenInfoIds(messages, sent.current))) {
      chunk.forEach((id) => sent.current.add(id));
      mutate(chunk);
    }
    // `updatedAt`: lần gửi lỗi (vd. 5xx) được gửi lại ở lượt tải kế, kể cả khi danh sách không đổi; lỗi không tự kích lượt tải nên không dồn dập.
  }, [messages, updatedAt, visible, mutate]);

  return { value, retry, newIds };
}
