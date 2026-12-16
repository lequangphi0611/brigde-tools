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
  /**
   * 109: lý do liên quan với người xem, thứ tự ưu tiên (lý do chính đứng đầu); `null` khi chưa khớp GitHub login; vắng ở server cũ.
   * Chuỗi, không ràng kiểu chặt: mã lạ thì bỏ qua (`toBellData`).
   */
  readonly reasons?: readonly string[] | null;
}

/** GitHub identity của người gọi (104): `matched` kèm login GitHub trả về; chưa khớp hay chưa kiểm được đều là `unmatched`. */
export type UnreadGitHubDto = { readonly state: "matched"; readonly login: string } | { readonly state: "unmatched" };

export interface UnreadDto {
  readonly count: number;
  readonly items: readonly UnreadItemDto[];
  readonly asOf: string;
  /** 104: vắng (server cũ) thì chuông không vẽ dòng trạng thái. */
  readonly github?: UnreadGitHubDto;
}

export const unreadQueryKey = ["translator", "unread"] as const;
/** Tiền tố query key của Inbox và trang issue (khai báo ở feature của chúng); đánh dấu xong phải tải lại chúng. */
const ISSUE_LIST_KEY = ["translator", "issue-list"] as const;
const ISSUE_PAGE_KEY = ["translator", "issue-page"] as const;
const VIEWING_PROJECT_KEY = ["translator", "viewing-project"] as const;

export const fetchUnread = (signal?: AbortSignal): Promise<FetchResult<UnreadDto>> => getJson("/api/unread", signal, (j) => j as UnreadDto);

/** Tải lại chuông (106: sau khi đổi Quan tâm; chỉ chuông đổi, Inbox và trang issue không). */
export function invalidateBell(client: QueryClient): Promise<unknown> {
  return client.invalidateQueries({ queryKey: unreadQueryKey });
}

/** Sau mọi lệnh đánh dấu: tải lại chuông, Inbox, trang issue và số chưa đọc theo project (không tự sửa cache). */
export function invalidateReadState(client: QueryClient): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: unreadQueryKey }),
    client.invalidateQueries({ queryKey: ISSUE_LIST_KEY }),
    client.invalidateQueries({ queryKey: ISSUE_PAGE_KEY }),
    client.invalidateQueries({ queryKey: VIEWING_PROJECT_KEY }),
  ]);
}

/** Lệnh đọc/chưa đọc mức `self` (103, D-4): `PUT`, cho mọi người có translator; ba `POST` cũ chỉ admin, web không gọi nữa. */
async function putJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
}

const issueUrl = (id: string, action: "read" | "unread"): string => `/api/issues/${encodeURIComponent(id)}/${action}`;

/** `upTo` = `lastTranslatedAt` mà UI đã hiển thị (server không nuốt bản dịch mới hơn). */
export const putMarkRead = (id: string, upTo: string | null): Promise<void> => putJson(issueUrl(id, "read"), { upTo });
export const putMarkUnread = (id: string): Promise<void> => putJson(issueUrl(id, "unread"), {});
export const putMarkAllRead = (upTo: string): Promise<void> => putJson("/api/unread/mark-all-read", { upTo });
