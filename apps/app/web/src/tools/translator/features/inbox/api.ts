import type { QueryClient } from "@tanstack/react-query";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { invalidateBell } from "../unread/index.ts";

/** Hình JSON của một dòng `GET /api/issues`. */
export interface IssueRowDto {
  readonly id: string;
  readonly repo: string | null;
  readonly number: number | null;
  readonly closed: boolean;
  readonly ghUpdatedAt: string;
  readonly titleSource: string;
  readonly titleTranslation: { readonly text: string; readonly stale: boolean } | null;
  readonly unread: boolean;
  readonly lastTranslatedAt: string | null;
  /** Khớp theo số issue khi tìm dạng "số hoặc chữ" (108, nhóm "Khớp số issue"). */
  readonly matchedByNumber: boolean;
  /** Người xem đang ghim issue này ở Inbox (111). */
  readonly pinned: boolean;
}

export type InboxState = "open" | "closed" | "all";

/** Tab Inbox (107): `relevant` = Liên quan tới tôi, `all` = Tất cả. */
export type InboxView = "relevant" | "all";

export interface InboxProjectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

/** Hình JSON của `GET /api/issues` (khớp `IssueListView` phía server; web không import server). */
export interface IssueListDto {
  /** Danh sách chính (khi không tìm, không gồm dòng đã ghim, 111). */
  readonly issues: readonly IssueRowDto[];
  /** Khối "Đã ghim" (111): mới cập nhật trước, ngoài trần 100 và `total`; luôn `[]` khi đang tìm. */
  readonly pinned: readonly IssueRowDto[];
  readonly total: number;
  /** Sau lọc project, tìm và tab (107), trước lọc trạng thái. */
  readonly counts: { readonly open: number; readonly closed: number };
  readonly projects: readonly InboxProjectDto[];
  readonly project: InboxProjectDto | null;
  /** `view` (107): tab hiệu lực; luôn `"all"` khi người xem chưa khớp GitHub login. */
  readonly filter: { readonly state: InboxState; readonly project: number | null; readonly q: string | null; readonly view: InboxView };
  /** 107: người xem đã khớp GitHub login → vẽ thanh tab. */
  readonly relevantTab: boolean;
  /** `ghUpdatedAt` của dòng đầu tiên bị cắt bởi trần 100; `null` khi không bị cắt (108). */
  readonly nextOmittedUpdatedAt: string | null;
}

/** Bộ lọc của Inbox, đã chuẩn hoá: `q` rỗng = không tìm; `view` (107) mặc định `relevant` (server bỏ qua khi chưa khớp). */
export interface InboxFilters {
  readonly state: InboxState;
  readonly project: number | undefined;
  readonly q: string;
  readonly view: InboxView;
}

/** Tiền tố query key; đánh dấu đã đọc / mở issue / tải nội dung làm mới mọi bộ lọc bằng tiền tố này. */
export const issueListQueryKeyBase = ["translator", "issue-list"] as const;
export const issueListQueryKey = (f: InboxFilters) => [...issueListQueryKeyBase, f.state, f.project ?? null, f.q, f.view] as const;

export const fetchIssueList = (f: InboxFilters, signal?: AbortSignal): Promise<FetchResult<IssueListDto>> => {
  const qs = new URLSearchParams({ state: f.state });
  if (f.project !== undefined) qs.set("project", String(f.project));
  if (f.q !== "") qs.set("q", f.q);
  // 107: vắng `view` = server tự chọn (Liên quan khi đã khớp, Tất cả khi chưa).
  if (f.view === "all") qs.set("view", "all");
  return getJson(`/api/issues?${qs.toString()}`, signal, (j) => j as IssueListDto);
};

/** Trang issue của một issue (khai báo ở feature issue-reader): ghim mới có thể bật Quan tâm (111) nên tải lại sau khi ghim. */
const issuePageKey = (id: string) => ["translator", "issue-page", id] as const;

/** Sau khi Ghim / Bỏ ghim (111): tải lại mọi bộ lọc của Inbox, chuông và trang issue của issue đó (không tự sửa cache). Trả khi tải xong. */
export function invalidateAfterInboxPin(client: QueryClient, issueId: string): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: issueListQueryKeyBase }),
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
