/**
 * Vị trí tooltip của `TruncatedText` (113 mục UI), thuần, toạ độ khung nhìn (CSS px, `position: fixed`):
 * dưới trigger `TOOLTIP_GAP` px, căn trái theo trigger; dưới thiếu chỗ mà trên rộng hơn thì lật lên; kẹp ngang và dọc trong
 * [`TOOLTIP_MARGIN`, cạnh − `TOOLTIP_MARGIN`]. `maxHeight` = chỗ của phía đã chọn: tooltip dài hơn thì cuộn bên trong, không bao giờ ra
 * ngoài khung nhìn.
 */

export const TOOLTIP_GAP = 4;
export const TOOLTIP_MARGIN = 8;
export const TOOLTIP_MAX_WIDTH = 480;

export interface TriggerRect {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface TooltipPlacement {
  readonly side: "below" | "above";
  readonly top: number;
  readonly left: number;
  readonly maxHeight: number;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(x, hi));

/** Bề rộng tối đa của tooltip trong khung nhìn rộng `viewportWidth`: `min(480, rộng − 16)`, không âm. */
export function tooltipMaxWidth(viewportWidth: number): number {
  return Math.max(0, Math.min(TOOLTIP_MAX_WIDTH, viewportWidth - 2 * TOOLTIP_MARGIN));
}

/**
 * `size` = kích thước tự nhiên của tooltip (chưa giới hạn chiều cao, bề rộng đã giới hạn bởi `tooltipMaxWidth`).
 * Trả vị trí góc trên-trái và chiều cao tối đa.
 */
export function tooltipPlacement(trigger: TriggerRect, size: Size, viewport: Size): TooltipPlacement {
  const below = viewport.height - TOOLTIP_MARGIN - (trigger.bottom + TOOLTIP_GAP);
  const above = trigger.top - TOOLTIP_GAP - TOOLTIP_MARGIN;
  const side = size.height <= below || below >= above ? "below" : "above";
  const room = side === "below" ? below : above;
  const maxHeight = Math.max(0, Math.min(viewport.height - 2 * TOOLTIP_MARGIN, room));
  const height = Math.min(size.height, maxHeight);
  const wantTop = side === "below" ? trigger.bottom + TOOLTIP_GAP : trigger.top - TOOLTIP_GAP - height;
  const top = clamp(wantTop, TOOLTIP_MARGIN, Math.max(TOOLTIP_MARGIN, viewport.height - TOOLTIP_MARGIN - height));
  const left = clamp(trigger.left, TOOLTIP_MARGIN, Math.max(TOOLTIP_MARGIN, viewport.width - TOOLTIP_MARGIN - size.width));
  return { side, top, left, maxHeight };
}

/** Trigger đã ra khỏi khung nhìn (cuộn / đổi cỡ): tooltip đóng. */
export function isOutOfViewport(rect: TriggerRect & { readonly right: number }, viewport: Size): boolean {
  return rect.bottom <= 0 || rect.top >= viewport.height || rect.right <= 0 || rect.left >= viewport.width;
}

/** Chữ một dòng của `TruncatedText`: mỗi xuống dòng thành một dấu cách (phần còn lại giữ nguyên văn). */
export function oneLineOf(text: string): string {
  return text.replace(/\r\n|\r|\n/g, " ");
}
