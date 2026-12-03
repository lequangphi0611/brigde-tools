/** Route danh sách có thể mở panel issue (027, ADR-0025). */
export type IssuePanelList = "/" | "/backlog" | "/queue";

/**
 * Tham số `navigate` / `Link` để mở issue dạng panel: ở lại route danh sách (không unmount), thêm search ẩn `issue`,
 * thanh địa chỉ hiện `/issues/<id>` (mask). `unmaskOnReload: true` bắt buộc: không có thì F5 hiện lại danh sách + panel.
 * `search` là search hiện tại của danh sách (giữ bộ lọc, ô tìm); `issue` cũ bị ghi đè.
 */
export function issuePanelNav<S extends object>(list: IssuePanelList, search: S, id: string) {
  return {
    to: list,
    search: { ...search, issue: id },
    mask: { to: "/issues/$id" as const, params: { id } },
    unmaskOnReload: true,
  };
}
