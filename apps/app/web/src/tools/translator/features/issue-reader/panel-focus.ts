/**
 * Bẫy Tab trong panel (027): `index` là vị trí phần tử đang focus trong dãy phần tử focus được của panel, -1 nếu focus nằm
 * ngoài dãy (gốc hộp thoại, hoặc đã rơi ra ngoài). Trả phần tử cần focus thay cho hành vi mặc định, hoặc `null` để để trình duyệt tự đi.
 * `strayInside`: focus nằm trong panel nhưng không thuộc dãy và không phải gốc panel (vd. `pre`/`table` cuộn được) → để trình duyệt tự đi.
 */
export function trapTarget(count: number, index: number, shift: boolean, strayInside = false): "first" | "last" | null {
  if (count === 0) return null;
  if (index < 0 && strayInside) return null;
  if (index < 0) return shift ? "last" : "first";
  if (shift && index === 0) return "last";
  if (!shift && index === count - 1) return "first";
  return null;
}

/** Selector của phần tử focus được bằng Tab (còn lọc thêm theo hiển thị ở nơi gọi). */
export const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Link của dòng danh sách ứng với issue (Inbox, Backlog, Hàng đợi đều đặt `data-issue-id` trên dòng), hoặc null. */
export function rowLinkOf(root: ParentNode, issueId: string): HTMLElement | null {
  const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-issue-id]"));
  for (const row of rows) {
    if (row.dataset["issueId"] === issueId) return row.querySelector<HTMLElement>("a");
  }
  return null;
}
