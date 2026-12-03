/** Chọn issue kế tiếp / trước theo thứ tự đang hiển thị (027, j/k trong panel). Hàm thuần, không biết DTO của danh sách. */

export type SequenceDirection = "next" | "prev";

/** Dãy id theo thứ tự hiển thị, đã bỏ trùng (giữ lần đầu). */
const dedupe = (ids: readonly string[]): readonly string[] => [...new Set(ids)];

/** Issue kế tiếp / trước `currentId`; hết đầu/cuối thì `null` (không vòng), `currentId` không còn trong dãy thì `null`. */
export function nextIssueId(ids: readonly string[], currentId: string, dir: SequenceDirection): string | null {
  const i = ids.indexOf(currentId);
  if (i < 0) return null;
  return ids[dir === "next" ? i + 1 : i - 1] ?? null;
}

/** Inbox: mọi dòng theo thứ tự hiển thị. */
export const inboxSequence = (rows: readonly { readonly id: string }[]): readonly string[] => dedupe(rows.map((r) => r.id));

/** Backlog: chỉ dòng có link tới trang issue (đã tải nội dung); dòng chỉ có mốc bị bỏ qua. */
export const backlogSequence = (rows: readonly { readonly id: string; readonly contentsLoaded: boolean }[]): readonly string[] =>
  dedupe(rows.filter((r) => r.contentsLoaded).map((r) => r.id));

/** Hàng đợi: đang dịch → đang chờ → lỗi; một issue có hai job (ADR-0012) chỉ tính lần đầu. */
export const queueSequence = (queue: {
  readonly running: readonly { readonly issueId: string }[];
  readonly waiting: readonly { readonly issueId: string }[];
  readonly failed: readonly { readonly issueId: string }[];
}): readonly string[] => dedupe([...queue.running, ...queue.waiting, ...queue.failed].map((r) => r.issueId));
