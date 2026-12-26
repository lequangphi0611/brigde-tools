/** Copy của nút Ghim (111 D-7, mục UI). Tên truy cập cố định mọi trạng thái; trạng thái đọc qua `aria-pressed` (WCAG 2.5.3). */
export const PIN_NAME = "Ghim";
export const PIN_TOOLTIP_OFF = "Ghim lên đầu Inbox";
export const PIN_TOOLTIP_ON = "Bỏ ghim";
export const PIN_ERROR = "Không ghim được, hãy thử lại.";
export const UNPIN_ERROR = "Không bỏ ghim được, hãy thử lại.";

/** Nút Ghim theo trạng thái server (111): `pressed` = đang ghim, `tooltip` theo trạng thái, `next` = giá trị gửi khi bấm. */
export function pinButtonView(pinned: boolean): { readonly pressed: boolean; readonly tooltip: string; readonly next: boolean } {
  return pinned ? { pressed: true, tooltip: PIN_TOOLTIP_ON, next: false } : { pressed: false, tooltip: PIN_TOOLTIP_OFF, next: true };
}

/** Câu lỗi theo lần gửi vừa hỏng: ghim (`true`) hay bỏ ghim (`false`). */
export const pinErrorText = (next: boolean): string => (next ? PIN_ERROR : UNPIN_ERROR);

/** Đích focus sau khi Ghim / Bỏ ghim xong và danh sách đã tải lại (111, mục UI "Focus và trả focus"). */
export type PinFocusTarget =
  | { readonly kind: "pin"; readonly issueId: string }
  | { readonly kind: "link"; readonly issueId: string }
  | { readonly kind: "empty" };

/**
 * Chọn đích focus (thuần): còn dòng của `issueId` → nút Ghim của nó (chỗ mới); không còn → link của dòng kế tiếp theo `order` (thứ tự
 * hiển thị lúc bấm) mà còn trong danh sách, không có thì dòng trước gần nhất; không còn dòng nào → `empty` (nút của trạng thái rỗng / `main`).
 */
export function pinFocusTarget(issueId: string, order: readonly string[], present: ReadonlySet<string>): PinFocusTarget {
  if (present.has(issueId)) return { kind: "pin", issueId };
  const at = order.indexOf(issueId);
  if (at >= 0) {
    for (let i = at + 1; i < order.length; i++) if (present.has(order[i]!)) return { kind: "link", issueId: order[i]! };
    for (let i = at - 1; i >= 0; i--) if (present.has(order[i]!)) return { kind: "link", issueId: order[i]! };
  }
  const first = [...present][0];
  return first !== undefined ? { kind: "link", issueId: first } : { kind: "empty" };
}

interface PinRow {
  readonly id: string;
  readonly pinned: boolean;
}

/** Cờ ghim của một issue trong kết quả `GET /api/issues`; không có dòng của nó thì `null` (chưa biết, 192). */
export function pinStateOf(data: { readonly pinned: readonly PinRow[]; readonly issues: readonly PinRow[] }, issueId: string): boolean | null {
  return [...data.pinned, ...data.issues].find((row) => row.id === issueId)?.pinned ?? null;
}
