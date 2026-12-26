import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { pendingDraftsQueryKey } from "../day/index.ts";
import { chatTextStore } from "./chat-text-store.ts";
import { chatQueryKey, draftDayQueryKey, fetchChat, sendChatMessage, startNewChat, type ChatDto, type TurnOutcome } from "./api.ts";

const sendTurnKey = ["worklog-assistant", "chat", "send"] as const;

/**
 * Luồng chat hiện hành (`GET /chat`, `POST /chat/messages`, `POST /chat/new`, 095 D-11). `GET /chat` rẻ (đọc DB + trạng thái key, không gọi
 * AI, không đọc Jira) nên query bật. Lượt thành công: thêm hai tin từ response vào query (rồi tải lại), tải lại nháp các `changedDates`.
 */
export function useChat() {
  const client = useQueryClient();
  const query = useQuery<ChatDto>({ queryKey: chatQueryKey, queryFn: ({ signal }) => fetchChat(signal), retry: false });

  // Lượt gửi còn chạy, kể cả lượt do lần mở trang trước gửi (rời trang rồi quay lại).
  const sending = useIsMutating({ mutationKey: sendTurnKey }) > 0;
  const send = useMutation<TurnOutcome, Error, { readonly text: string; readonly boardDate: string }>({
    mutationKey: sendTurnKey,
    mutationFn: ({ text, boardDate }) => sendChatMessage(text, boardDate),
    onSuccess: (outcome, { text }) => {
      if (outcome.ok) {
        // Ở đây chứ không ở trang: callback của hook vẫn chạy khi người dùng đã sang trang khác (192 AC-12).
        chatTextStore.sent(text);
        client.setQueryData<ChatDto>(chatQueryKey, (old) => (old === undefined ? old : { ...old, messages: [...old.messages, ...outcome.messages] }));
        for (const day of outcome.changedDates) void client.invalidateQueries({ queryKey: draftDayQueryKey(day), exact: true });
        void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
        void client.invalidateQueries({ queryKey: chatQueryKey, exact: true });
      } else if (outcome.failure.error === "ai_unavailable") {
        const reason = outcome.failure.reason;
        client.setQueryData<ChatDto>(chatQueryKey, (old) => (old === undefined ? old : { ...old, ai: reason }));
        void client.invalidateQueries({ queryKey: chatQueryKey, exact: true });
      }
    },
  });

  const startNew = useMutation<boolean, Error, void>({
    mutationFn: () => startNewChat(),
    onSuccess: (ok) => {
      if (ok) client.setQueryData<ChatDto>(chatQueryKey, (old) => (old === undefined ? old : { ...old, messages: [] }));
      void client.invalidateQueries({ queryKey: chatQueryKey, exact: true });
    },
  });

  return { query, send, sending, startNew };
}
