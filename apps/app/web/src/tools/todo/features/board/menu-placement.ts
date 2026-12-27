import { clamp, TOOLTIP_GAP as GAP, TOOLTIP_MARGIN as MARGIN, type Size } from "../../../../shared/ui/tooltip-placement.ts";

/** Chỗ quanh ⋯ lúc mở menu, toạ độ khung nhìn. */
export interface MenuAnchor {
  /** Nút ⋯ đã bấm. */
  readonly trigger: { readonly top: number; readonly left: number; readonly right: number };
  /** Dòng chứa ⋯ (dòng việc, mục trong dải, dải tên sticky). */
  readonly row: { readonly top: number; readonly bottom: number };
  /** Mép phải ⋯ của dải tên sticky chứa dòng: thanh cuộn làm ⋯ của dòng lùi vào. `null` = không thuộc sticky. */
  readonly barRight: number | null;
}

export interface MenuPlacement {
  readonly left: number;
  readonly top: number;
  /** Menu cao hơn mức này thì cuộn bên trong. */
  readonly maxHeight: number;
}

/**
 * Menu nổi của ⋯ (162): bên phải ⋯, mép trên ngang ⋯, thiếu chỗ dưới thì đẩy lên. Không đủ chỗ bên phải thì bên trái ⋯, dưới dòng; dưới
 * không đủ mà trên rộng hơn thì lật lên. Cả hai chừa trống cột ⋯. `size` = cỡ tự nhiên của menu.
 */
export function menuPlacement({ trigger, row, barRight }: MenuAnchor, size: Size, viewport: Size): MenuPlacement {
  const tallest = Math.max(0, viewport.height - 2 * MARGIN);
  const beside = Math.max(trigger.right, barRight ?? trigger.right) + GAP;
  if (beside + size.width <= viewport.width - MARGIN) {
    const top = clamp(trigger.top, MARGIN, Math.max(MARGIN, viewport.height - MARGIN - Math.min(size.height, tallest)));
    return { left: beside, top, maxHeight: Math.max(0, viewport.height - MARGIN - top) };
  }
  const left = clamp(trigger.left - GAP - size.width, MARGIN, Math.max(MARGIN, viewport.width - MARGIN - size.width));
  const below = viewport.height - MARGIN - (row.bottom + GAP);
  const above = row.top - GAP - MARGIN;
  const down = size.height <= below || below >= above;
  const maxHeight = clamp(down ? below : above, 0, tallest);
  const height = Math.min(size.height, maxHeight);
  const top = clamp(down ? row.bottom + GAP : row.top - GAP - height, MARGIN, Math.max(MARGIN, viewport.height - MARGIN - height));
  // Lật lên: menu cao thêm lúc đang mở thì cuộn bên trong, không dài xuống che dòng. `top` đứng yên nên trần tính từ nó.
  return { left, top, maxHeight: down ? maxHeight : clamp(Math.min(row.top - GAP, viewport.height - MARGIN) - top, 0, tallest) };
}
