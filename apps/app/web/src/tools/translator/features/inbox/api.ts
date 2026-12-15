import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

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
}

export type InboxState = "open" | "closed" | "all";

export interface InboxProjectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

/** Hình JSON của `GET /api/issues` (khớp `IssueListView` phía server; web không import server). */
export interface IssueListDto {
  readonly issues: readonly IssueRowDto[];
  readonly total: number;
  /** Sau lọc project và tìm, trước lọc trạng thái. */
  readonly counts: { readonly open: number; readonly closed: number };
  readonly projects: readonly InboxProjectDto[];
  readonly project: InboxProjectDto | null;
  readonly filter: { readonly state: InboxState; readonly project: number | null; readonly q: string | null };
  /** `ghUpdatedAt` của dòng đầu tiên bị cắt bởi trần 100; `null` khi không bị cắt (108). */
  readonly nextOmittedUpdatedAt: string | null;
}

/** Bộ lọc của Inbox, đã chuẩn hoá: `q` rỗng = không tìm. */
export interface InboxFilters {
  readonly state: InboxState;
  readonly project: number | undefined;
  readonly q: string;
}

/** Tiền tố query key; đánh dấu đã đọc / mở issue / tải nội dung làm mới mọi bộ lọc bằng tiền tố này. */
export const issueListQueryKeyBase = ["translator", "issue-list"] as const;
export const issueListQueryKey = (f: InboxFilters) => [...issueListQueryKeyBase, f.state, f.project ?? null, f.q] as const;

export const fetchIssueList = (f: InboxFilters, signal?: AbortSignal): Promise<FetchResult<IssueListDto>> => {
  const qs = new URLSearchParams({ state: f.state });
  if (f.project !== undefined) qs.set("project", String(f.project));
  if (f.q !== "") qs.set("q", f.q);
  return getJson(`/api/issues?${qs.toString()}`, signal, (j) => j as IssueListDto);
};
