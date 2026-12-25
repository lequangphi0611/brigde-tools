import type { QueryClient } from "@tanstack/react-query";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { invalidateBell } from "../unread/index.ts";

/** Trang issue của một issue (khai báo ở feature issue-reader): ghim mới có thể bật Quan tâm (111) nên tải lại sau khi ghim. */
const issuePageKey = (id: string) => ["translator", "issue-page", id] as const;
/** Tiền tố query của danh sách issue (khai báo ở feature inbox). */
const issueListKey = ["translator", "issue-list"] as const;

/** Sau khi Ghim / Bỏ ghim (111): tải lại mọi bộ lọc của Inbox, chuông và trang issue của issue đó (không tự sửa cache). Trả khi tải xong. */
export function invalidateAfterInboxPin(client: QueryClient, issueId: string): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: issueListKey }),
    invalidateBell(client),
    client.invalidateQueries({ queryKey: issuePageKey(issueId), exact: true }),
  ]);
}

/** Ghim / Bỏ ghim ở Inbox (111): `PUT /api/issues/:id/inbox-pin` (mức `self`). Lỗi (không 2xx) thì ném. */
export async function putInboxPin(issueId: string, pinned: boolean): Promise<void> {
  const res = await fetch(`/api/issues/${encodeURIComponent(issueId)}/inbox-pin`, {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ pinned }),
  });
  if (!res.ok) throw new Error(`inbox-pin ${res.status}`);
}

interface PinRowsDto {
  readonly issues: ReadonlyArray<{ readonly id: string; readonly pinned: boolean }>;
  readonly pinned: ReadonlyArray<{ readonly id: string; readonly pinned: boolean }>;
}

/** Nằm dưới tiền tố của danh sách nên Ghim và tín hiệu đẩy làm mới nó như Inbox. */
export const pinRowsQueryKey = (issueNumber: number) => [...issueListKey, "pin-state", issueNumber] as const;

/**
 * Dòng của một issue trong `GET /api/issues` (192, không thêm API): tìm theo số, mọi trạng thái, mọi tab, ở project đang xem. Dùng tìm thay vì
 * cả danh sách để không vướng trần số dòng.
 */
export const fetchPinRows = (issueNumber: number, signal?: AbortSignal): Promise<FetchResult<PinRowsDto>> => {
  const qs = new URLSearchParams({ state: "all", view: "all", q: `#${issueNumber}` });
  return getJson(`/api/issues?${qs.toString()}`, signal, (j) => j as PinRowsDto);
};
