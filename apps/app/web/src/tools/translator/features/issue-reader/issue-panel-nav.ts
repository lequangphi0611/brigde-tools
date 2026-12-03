/** Route danh sách có thể mở panel issue (027, ADR-0025). */
export type IssuePanelList = "/" | "/backlog" | "/queue";

/** Dấu trong history state của mục lịch sử do việc mở panel tạo ra: đóng panel thì lùi lịch sử thay vì thêm mục mới. */
export const PANEL_HISTORY_FLAG = "issuePanel";

/**
 * Tham số `navigate` / `Link` để mở issue dạng panel: ở lại route danh sách (không unmount), thêm search ẩn `issue`,
 * thanh địa chỉ hiện `/issues/<id>` (mask). `unmaskOnReload: true` bắt buộc: không có thì F5 hiện lại danh sách + panel.
 * `search` là search hiện tại của danh sách (giữ bộ lọc, ô tìm); `issue` cũ bị ghi đè.
 */
export function issuePanelNav<S extends object>(list: IssuePanelList, search: S, id: string) {
  return {
    to: list,
    search: { ...search, issue: id },
    // `unmaskOnReload` phải nằm trong mask: router chỉ đọc nó từ vị trí đã che khi ghi `__tempKey` vào history (kiểm chứng e2e AC-10).
    mask: { to: "/issues/$id" as const, params: { id }, unmaskOnReload: true },
    unmaskOnReload: true,
    // Kiểu `HistoryState` của TanStack không mở rộng được từ đây (gói history không resolve được); ép kiểu ở một chỗ này.
    state: ((prev: object) => ({ ...prev, [PANEL_HISTORY_FLAG]: true })) as never,
  };
}
