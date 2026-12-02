import type { QueryClient } from "@tanstack/react-query";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** Một mục của `GET /api/unread` (khớp `UnreadQuery` phía server; web không import server). */
export interface UnreadItemDto {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly projectTitle: string | null;
  readonly at: string;
}

export interface UnreadDto {
  readonly count: number;
  readonly items: readonly UnreadItemDto[];
  readonly asOf: string;
}

export const unreadQueryKey = ["translator", "unread"] as const;
/** Tiền tố query key của Inbox và trang issue (khai báo ở feature của chúng); đánh dấu xong phải tải lại chúng. */
const ISSUE_LIST_KEY = ["translator", "issue-list"] as const;
const ISSUE_PAGE_KEY = ["translator", "issue-page"] as const;

export const fetchUnread = (signal?: AbortSignal): Promise<FetchResult<UnreadDto>> => getJson("/api/unread", signal, (j) => j as UnreadDto);

/** Sau mọi lệnh đánh dấu: tải lại chuông, Inbox và trang issue (không tự sửa cache). */
export function invalidateReadState(client: QueryClient): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: unreadQueryKey }),
    client.invalidateQueries({ queryKey: ISSUE_LIST_KEY }),
    client.invalidateQueries({ queryKey: ISSUE_PAGE_KEY }),
  ]);
}

async function postJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
}

const issueUrl = (id: string, action: "read" | "unread"): string => `/api/issues/${encodeURIComponent(id)}/${action}`;

/** `upTo` = `lastTranslatedAt` mà UI đã hiển thị (server không nuốt bản dịch mới hơn). */
export const postMarkRead = (id: string, upTo: string | null): Promise<void> => postJson(issueUrl(id, "read"), { upTo });
export const postMarkUnread = (id: string): Promise<void> => postJson(issueUrl(id, "unread"), {});
export const postMarkAllRead = (upTo: string): Promise<void> => postJson("/api/unread/mark-all-read", { upTo });
