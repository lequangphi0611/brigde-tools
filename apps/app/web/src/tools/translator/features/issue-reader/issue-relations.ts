import type { IssueSubIssuesDto, RelatedIssueDto } from "./api.ts";

/** Copy của khối quan hệ (054b, mục UI "Copy"). */
export const RELATIONS_COPY = {
  parentLabel: "Issue cha",
  parentHidden: "nằm ngoài phạm vi của bạn",
  offBoard: "Ngoài board",
  opensGitHub: " (mở GitHub ở tab mới)",
  heading: "Sub-issue",
  closed: "Đã đóng",
  notLoaded: "Chưa tải nội dung",
  statusSr: "Status ",
  assigneesSr: "Giao cho ",
  hidden: (n: number) => `${n} sub-issue ngoài phạm vi của bạn`,
  inaccessible: (n: number) => `${n} sub-issue app không đọc được trên GitHub`,
  more: (k: number) => `Hiện thêm ${k} sub-issue`,
  less: "Thu gọn",
  error: "Không tải được issue cha và sub-issue.",
  retry: "Thử lại",
  retrying: "Đang thử lại…",
} as const;

/** Quá số dòng này thì khối Sub-issue thu gọn, mặc định chỉ hiện chừng ấy dòng đầu (UI-5). */
export const SUB_ISSUE_COLLAPSE_AT = 10;

const sameRepo = (a: string, b: string | null): boolean => b !== null && a.toLowerCase() === b.toLowerCase();

/**
 * Nhãn số của issue liên quan (UI "Quy tắc nhãn số", AC-13): `in_app` → `#n` khi cùng repo với issue đang xem (không phân biệt hoa
 * thường), không thì `owner/repo#n`; `off_board` → luôn `owner/repo#n`. Repo của issue đang xem không biết (`null`) → coi như khác repo.
 */
export function relatedIssueRef(rel: RelatedIssueDto, viewedRepo: string | null): string {
  if (rel.kind === "in_app" && sameRepo(rel.repo, viewedRepo)) return `#${rel.number}`;
  return `${rel.repo}#${rel.number}`;
}

/** Title hiện ra của issue liên quan: chữ, ngôn ngữ, và tooltip (title đầy đủ; Việt + xuống dòng + Nhật khi có bản dịch). */
export interface RelatedTitle {
  readonly text: string;
  readonly lang: "vi" | "ja";
  readonly tooltip: string;
}

/** `in_app` có bản dịch title (kể cả `stale`, như dòng Inbox) → chữ Việt; không thì `titleSource`; `off_board` → `title` (Nhật). */
export function relatedTitle(rel: RelatedIssueDto): RelatedTitle {
  if (rel.kind === "off_board") return { text: rel.title, lang: "ja", tooltip: rel.title };
  if (rel.titleTranslation !== null) return { text: rel.titleTranslation.text, lang: "vi", tooltip: `${rel.titleTranslation.text}\n${rel.titleSource}` };
  return { text: rel.titleSource, lang: "ja", tooltip: rel.titleSource };
}

/** Những gì một dòng sub-issue hiện (UI-3, UI-4). `status` / `assignees` `null` = không hiện phần đó. */
export interface SubIssueRowView {
  readonly ref: string;
  readonly title: RelatedTitle;
  readonly closed: boolean;
  /** Chỉ `in_app`; `off_board` luôn `null` (không có dữ liệu). */
  readonly contentsLoaded: boolean | null;
  readonly status: string | null;
  /** Login nối ", " (không "@"); `null` khi không có ai. */
  readonly assignees: string | null;
}

export function subIssueRowView(rel: RelatedIssueDto, viewedRepo: string | null): SubIssueRowView {
  const base = { ref: relatedIssueRef(rel, viewedRepo), title: relatedTitle(rel), closed: rel.closed };
  if (rel.kind === "off_board") return { ...base, contentsLoaded: null, status: null, assignees: null };
  return {
    ...base,
    contentsLoaded: rel.contentsLoaded,
    status: rel.status,
    assignees: rel.assignees.length > 0 ? rel.assignees.join(", ") : null,
  };
}

/** Dòng Issue cha có hiện không (UI-1): `parent` khác `null`. */
export const showParent = (view: IssueSubIssuesDto): boolean => view.parent !== null;

/** Khối Sub-issue có hiện không (UI-2): `subIssues` khác `null` và `total > 0`. */
export const showSubIssues = (view: IssueSubIssuesDto): boolean => view.subIssues !== null && view.subIssues.total > 0;

/** Khối quan hệ có thêm gì vào trang không (D-2, AC-13): cha khác `null` hoặc có sub-issue. Không thì issue trông như hôm nay. */
export const showRelations = (view: IssueSubIssuesDto): boolean => showParent(view) || showSubIssues(view);

/** Thu gọn (UI-5): dòng đang hiện và số dòng còn ẩn (`hiddenRows` 0 → không có nút). */
export function collapsedRows<T>(items: readonly T[], expanded: boolean): { readonly rows: readonly T[]; readonly hiddenRows: number; readonly collapsible: boolean } {
  const collapsible = items.length > SUB_ISSUE_COLLAPSE_AT;
  if (!collapsible) return { rows: items, hiddenRows: 0, collapsible };
  const hiddenRows = items.length - SUB_ISSUE_COLLAPSE_AT;
  return { rows: expanded ? items : items.slice(0, SUB_ISSUE_COLLAPSE_AT), hiddenRows, collapsible };
}
