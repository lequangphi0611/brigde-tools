import type { InboxFilters, InboxState } from "./api.ts";

/** Search params của `/` sau `validateSearch`: giá trị mặc định (Mở, mọi project, không từ khoá) vắng mặt. */
export interface InboxSearch {
  readonly state?: InboxState | undefined;
  readonly project?: number | undefined;
  readonly q?: string | undefined;
}

/** URL → bộ lọc đầy đủ (điền mặc định). */
export const filtersFromSearch = (s: InboxSearch): InboxFilters => ({ state: s.state ?? "open", project: s.project, q: s.q?.trim() ?? "" });

/** Bộ lọc → search params, bỏ giá trị mặc định để `/` không có tham số khi chưa lọc (022, 006b, 013b khoá `/\/$/`). */
export function searchFromFilters(f: InboxFilters): { state?: InboxState; project?: number; q?: string } {
  const q = f.q.trim();
  return {
    ...(f.state !== "open" ? { state: f.state } : {}),
    ...(f.project !== undefined ? { project: f.project } : {}),
    ...(q !== "" ? { q } : {}),
  };
}

export type EmptyKind = "empty" | "no-results" | "list";

/**
 * Danh sách rỗng có hai nghĩa (spec 010, phản biện 8): `empty` = phạm vi chưa có issue đã tải nào và không tìm;
 * `no-results` = rỗng vì lọc/tìm; còn lại có dòng.
 */
export function listKind(data: { readonly issues: readonly unknown[]; readonly counts: { readonly open: number; readonly closed: number } }, q: string): EmptyKind {
  if (data.issues.length > 0) return "list";
  return q === "" && data.counts.open + data.counts.closed === 0 ? "empty" : "no-results";
}

export const truncatedLine = (shown: number, total: number): string => `Đang hiện ${shown} / ${total} issue. Dùng ô tìm để thu hẹp.`;

export const projectLabel = (p: { readonly title: string | null; readonly owner: string; readonly number: number }): string =>
  p.title !== null && p.title.trim() !== "" ? p.title : `${p.owner}/${p.number}`;

export const STATE_OPTIONS: ReadonlyArray<{ readonly state: InboxState; readonly label: string; readonly testId: string }> = [
  { state: "open", label: "Mở", testId: "inbox-state-open" },
  { state: "closed", label: "Đóng", testId: "inbox-state-closed" },
  { state: "all", label: "Tất cả", testId: "inbox-state-all" },
];
