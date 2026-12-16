import type { InboxFilters, InboxState, InboxView } from "./api.ts";

/**
 * Search params của `/` sau `validateSearch`: giá trị mặc định (Mở, không từ khoá) vắng mặt. `project` chỉ còn là link chuyển
 * project (048): hợp lệ thì `beforeLoad` bỏ nó khỏi URL; không hợp lệ thì ở lại để hiện "không tìm thấy" (không bao giờ do `go` ghi).
 */
export interface InboxSearch {
  readonly state?: InboxState | undefined;
  readonly project?: number | undefined;
  readonly q?: string | undefined;
  /** Tab Inbox (107): chỉ `all` lên URL; vắng = mặc định (Liên quan khi đã khớp). */
  readonly view?: InboxView | undefined;
}

/** URL → bộ lọc đầy đủ (điền mặc định). `project` = project được hỏi tường minh qua link cũ không hợp lệ, không phải lựa chọn của người xem. */
export const filtersFromSearch = (s: InboxSearch): InboxFilters => ({
  state: s.state ?? "open",
  project: s.project,
  q: s.q?.trim() ?? "",
  view: s.view ?? "relevant",
});

/**
 * Bộ lọc → search params, bỏ giá trị mặc định để `/` không có tham số khi chưa lọc (022, 006b, 013b khoá `/\/$/`). Không ghi `project` (048).
 * Tab (107): chỉ ghi `view: "all"`.
 */
export function searchFromFilters(f: InboxFilters): { state?: InboxState; q?: string; view?: "all" } {
  const q = f.q.trim();
  return {
    ...(f.state !== "open" ? { state: f.state } : {}),
    ...(q !== "" ? { q } : {}),
    ...(f.view === "all" ? { view: "all" as const } : {}),
  };
}

/**
 * Bộ lọc mà dữ liệu đang hiển thị thực sự thuộc về (server echo `filter`). Khi `keepPreviousData` còn giữ dữ liệu của key cũ,
 * URL đã đổi nhưng dữ liệu chưa: quyết định trạng thái (not-found / empty / no-results) phải dựa vào đây, URL chỉ cho control.
 */
export const dataFilters = (data: {
  readonly filter: { readonly state: InboxState; readonly project: number | null; readonly q: string | null; readonly view: InboxView };
}): InboxFilters => ({
  state: data.filter.state,
  project: data.filter.project ?? undefined,
  q: data.filter.q ?? "",
  view: data.filter.view,
});

/** Project được hỏi (theo `filter` của dữ liệu) không có trong danh sách đang theo dõi. */
export const projectNotFound = (data: { readonly project: unknown; readonly filter: { readonly project: number | null } }): number | null =>
  data.filter.project !== null && data.project === null ? data.filter.project : null;

export type EmptyKind = "relevant-empty" | "empty" | "no-results" | "list";

/**
 * Danh sách rỗng có ba nghĩa (spec 010, phản biện 8; 107 D-5): `relevant-empty` = tab Liên quan tới tôi không có issue nào (không tìm);
 * `empty` = phạm vi chưa có issue đã tải nào và không tìm; `no-results` = rỗng vì lọc/tìm; còn lại có dòng.
 */
export function listKind(
  data: { readonly issues: readonly unknown[]; readonly counts: { readonly open: number; readonly closed: number }; readonly filter: { readonly view: InboxView } },
  q: string,
): EmptyKind {
  if (data.issues.length > 0) return "list";
  if (q !== "" || data.counts.open + data.counts.closed > 0) return "no-results";
  return data.filter.view === "relevant" ? "relevant-empty" : "empty";
}

export const truncatedLine = (shown: number, total: number): string => `Đang hiện ${shown} / ${total} issue. Dùng ô tìm để thu hẹp.`;

export const projectLabel = (p: { readonly title: string | null; readonly owner: string; readonly number: number }): string =>
  p.title !== null && p.title.trim() !== "" ? p.title : `${p.owner}/${p.number}`;

export const STATE_OPTIONS: ReadonlyArray<{ readonly state: InboxState; readonly label: string; readonly testId: string }> = [
  { state: "open", label: "Mở", testId: "inbox-state-open" },
  { state: "closed", label: "Đóng", testId: "inbox-state-closed" },
  { state: "all", label: "Tất cả", testId: "inbox-state-all" },
];

/** Hai tab Inbox theo thứ tự (107, mục UI): id/testid là hợp đồng e2e. */
export const VIEW_TABS: ReadonlyArray<{ readonly view: InboxView; readonly label: string; readonly id: string }> = [
  { view: "relevant", label: "Liên quan tới tôi", id: "inbox-view-relevant" },
  { view: "all", label: "Tất cả", id: "inbox-view-all" },
];

/** Phím trên thanh tab (107, mẫu tablist): ←/→ chuyển vòng, Home/End về đầu/cuối; phím khác → `null`. */
export function tabKeyTarget(key: string, current: InboxView): InboxView | null {
  const i = VIEW_TABS.findIndex((t) => t.view === current);
  const n = VIEW_TABS.length;
  const at = (j: number): InboxView => VIEW_TABS[((j % n) + n) % n]!.view;
  switch (key) {
    case "ArrowRight":
      return at(i + 1);
    case "ArrowLeft":
      return at(i - 1);
    case "Home":
      return at(0);
    case "End":
      return at(n - 1);
    default:
      return null;
  }
}
