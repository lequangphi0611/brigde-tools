import { getJson, type FetchResult } from "../../shared/api/get-json.ts";

/** Query của người nhận (223). Chủ đề `app.messages` tải lại cả hai (`change-feed/topics.ts`). */
export const unreadMessagesQueryKey = ["app", "messages", "unread"] as const;
export const myMessagesQueryKey = ["app", "messages", "list"] as const;

export type MessageLevel = "info" | "important";

/** DTO khai báo lại từ server (web không import server). */
export interface MessageDto {
  readonly id: number;
  readonly level: MessageLevel;
  readonly body: string;
  readonly sentAt: string;
  readonly read: boolean;
}

export interface UnreadMessagesDto {
  readonly count: number;
  readonly important: readonly MessageDto[];
}

export const fetchUnreadMessages = (signal: AbortSignal): Promise<FetchResult<UnreadMessagesDto>> =>
  getJson("/api/messages/unread", signal, (json) => {
    const { count, important } = json as UnreadMessagesDto;
    if (typeof count !== "number" || !Array.isArray(important)) throw new Error("messages/unread: sai dạng");
    return { count, important };
  });

export const fetchMyMessages = (signal: AbortSignal): Promise<FetchResult<readonly MessageDto[]>> =>
  getJson("/api/messages", signal, (json) => {
    const { messages } = json as { messages: readonly MessageDto[] };
    if (!Array.isArray(messages)) throw new Error("messages: sai dạng");
    return messages;
  });

/** Lời gọi ghi: lỗi mạng hay status khác 2xx thì ném. */
async function write(method: "POST" | "PUT", url: string, body: unknown): Promise<void> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
}

export const putSeenMessages = (ids: readonly number[]): Promise<void> => write("PUT", "/api/messages/seen", { ids });
export const postAckMessage = (id: number): Promise<void> => write("POST", `/api/messages/${id}/ack`, {});
