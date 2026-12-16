/**
 * Chế độ bố cục của panel issue theo bề rộng cửa sổ (112 D-2, mục UI): `side` (panel cạnh danh sách, danh sách co lại, không chồng)
 * khi cửa sổ ≥ `PANEL_SIDE_MIN`, `cover` (panel phủ vùng nội dung, chừa shell) khi hẹp hơn.
 * CSS dùng cùng số qua `@media (min-width: 1200px)`; JS đọc `window.innerWidth` (cùng bề rộng mà media query dùng).
 */
export const PANEL_SIDE_MIN = 1200;

export type PanelLayout = "side" | "cover";

/** Media query tương ứng với `side`. */
export const PANEL_SIDE_QUERY = `(min-width: ${PANEL_SIDE_MIN}px)`;

export function panelLayoutMode(width: number): PanelLayout {
  return width >= PANEL_SIDE_MIN ? "side" : "cover";
}

/** Vùng danh sách bị panel che (`inert`: không nhận focus, không có trong cây truy cập)? Chỉ ở `cover`. */
export function listInert(mode: PanelLayout): boolean {
  return mode === "cover";
}
