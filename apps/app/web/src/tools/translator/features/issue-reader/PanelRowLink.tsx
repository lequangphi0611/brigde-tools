import { createLink } from "@tanstack/react-router";
import { forwardRef, type AnchorHTMLAttributes } from "react";

interface RowAnchorProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** Link của issue đang mở trong panel (112): `aria-current="true"`. */
  readonly panelCurrent?: boolean;
}

/**
 * Thẻ `<a>` của link dòng: bỏ `aria-current="page"` mà router tự gắn khi link "đang hoạt động" (search của link trùng search hiện tại,
 * tức issue đang mở) và thay bằng `aria-current="true"` theo `panelCurrent` (mục UI 112: dòng đang mở không phải "trang hiện tại").
 */
const RowAnchor = forwardRef<HTMLAnchorElement, RowAnchorProps>(function RowAnchor({ panelCurrent = false, "aria-current": _routerActive, ...rest }, ref) {
  return <a ref={ref} {...rest} {...(panelCurrent ? { "aria-current": "true" as const } : {})} />;
});

/** Link mở issue dạng panel từ một dòng danh sách (Inbox, Backlog, Hàng đợi): nhận tham số của `issuePanelNav` như `Link` + `panelCurrent`. */
export const PanelRowLink = createLink(RowAnchor);
