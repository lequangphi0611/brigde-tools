/** Route danh sách có thể mở panel issue (027, ADR-0025). */
export type IssuePanelList = "/" | "/backlog" | "/queue";

/** Dấu trong history state của mục lịch sử do việc mở panel tạo ra: đóng panel thì lùi lịch sử thay vì thêm mục mới. */
export const PANEL_HISTORY_FLAG = "issuePanel";

/** Search của danh sách (bỏ `issue`) lúc panel mở lần đầu, giữ trong history state để biết bộ lọc có đổi trong lúc panel mở (112 D-4). */
export const PANEL_OPENED_SEARCH = "issuePanelFrom";

export interface IssuePanelNavOptions {
  /** Panel đang mở: điều hướng `replace` (không thêm lịch sử), giữ nguyên state của mục hiện tại (cờ, search lúc mở) (112 D-3, D-4). */
  readonly panelOpen?: boolean;
}

const withoutIssue = (search: object): Record<string, unknown> => {
  const { issue: _drop, ...rest } = search as Record<string, unknown>;
  return rest;
};

/**
 * Tham số `navigate` / `Link` để mở issue dạng panel: ở lại route danh sách (không unmount), thêm search ẩn `issue`,
 * thanh địa chỉ hiện `/issues/<id>` (mask). `unmaskOnReload: true` bắt buộc: không có thì F5 hiện lại danh sách + panel.
 * `search` là search hiện tại của danh sách (giữ bộ lọc, ô tìm); `issue` cũ bị ghi đè.
 * Panel chưa mở: `push` một mục có cờ `issuePanel` + search lúc mở. Panel đang mở (`panelOpen`): `replace`, giữ nguyên state của
 * mục hiện tại (cờ và search lúc mở, hoặc không cờ), nên Back/Esc/nút Đóng vẫn về danh sách như cách panel được mở (112 D-3; như j/k, 027 AC-19).
 */
export function issuePanelNav<S extends object>(list: IssuePanelList, search: S, id: string, { panelOpen = false }: IssuePanelNavOptions = {}) {
  const opened = withoutIssue(search);
  return {
    to: list,
    search: { ...search, issue: id },
    // `unmaskOnReload` phải nằm trong mask: router chỉ đọc nó từ vị trí đã che khi ghi `__tempKey` vào history (kiểm chứng e2e AC-10).
    mask: { to: "/issues/$id" as const, params: { id }, unmaskOnReload: true },
    unmaskOnReload: true,
    ...(panelOpen ? { replace: true as const } : {}),
    // Kiểu `HistoryState` của TanStack không mở rộng được từ đây (gói history không resolve được); ép kiểu ở một chỗ này.
    // Panel đang mở: giữ nguyên state của mục hiện tại. Không thêm cờ vào mục không có cờ (panel mở bằng URL gõ `/?issue=X`, 031 AC-11),
    // để đóng panel vẫn `replace` chứ không lùi lịch sử ra khỏi app.
    state: ((prev: object) => (panelOpen ? prev : { ...prev, [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: opened })) as never,
  };
}

/** Bỏ `issue` và giá trị `undefined`, sắp khoá: dạng so sánh được của search danh sách. */
const normalized = (search: object): string => {
  const entries = Object.entries(withoutIssue(search))
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(entries);
};

/** Hai search của danh sách giống nhau (bỏ `issue`, bỏ giá trị `undefined`, không kể thứ tự khoá)? */
export const sameListSearch = (a: object, b: object): boolean => normalized(a) === normalized(b);

/**
 * Cách đóng panel (112 D-4, AC-16): `"back"` (lùi lịch sử, không thêm mục) khi mục hiện tại do việc mở panel tạo ra (có cờ) và
 * search của danh sách không đổi từ lúc mở; `"replace"` (bỏ `issue` khỏi search bằng `replace`, giữ bộ lọc hiện tại) khi không có cờ
 * hoặc bộ lọc/ô tìm đã đổi trong lúc panel mở. Mục có cờ mà thiếu search lúc mở thì coi như không đổi (như 027).
 */
export function closeStrategy(entryState: Readonly<Record<string, unknown>>, currentSearch: object): "back" | "replace" {
  if (entryState[PANEL_HISTORY_FLAG] !== true) return "replace";
  const opened = entryState[PANEL_OPENED_SEARCH];
  if (opened === undefined || opened === null || typeof opened !== "object") return "back";
  return sameListSearch(opened, currentSearch) ? "back" : "replace";
}
