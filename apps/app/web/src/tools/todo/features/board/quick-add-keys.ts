export interface KeyPress {
  readonly key: string;
  readonly isComposing: boolean;
  readonly keyCode: number;
  readonly repeat: boolean;
}

/** Escape thật: không phải Escape của bộ gõ đang ghép chữ (để huỷ chữ đang ghép). */
export function isCancelKey(press: KeyPress): boolean {
  return press.key === "Escape" && !press.isComposing && press.keyCode !== 229;
}

/**
 * Phím trong ô ghi nhanh và ô tên sticky: `submit` = Enter thật; `block` = Enter không được gửi (bộ gõ đang ghép chữ, hoặc giữ phím);
 * `ignore` = phím khác.
 */
export function enterAction(press: KeyPress): "submit" | "block" | "ignore" {
  if (press.key !== "Enter") return "ignore";
  return press.isComposing || press.keyCode === 229 || press.repeat ? "block" : "submit";
}
