/** Route danh sách có thể mở panel issue (027, ADR-0025). */
export type IssuePanelList = "/" | "/backlog" | "/queue";

/** Dấu trong history state của mục lịch sử do việc mở panel tạo ra: đóng panel thì lùi lịch sử thay vì thêm mục mới. */
export const PANEL_HISTORY_FLAG = "issuePanel";

/** Search của danh sách (bỏ `issue`) lúc panel mở lần đầu, giữ trong history state để biết bộ lọc có đổi trong lúc panel mở (112 D-4). */
export const PANEL_OPENED_SEARCH = "issuePanelFrom";

/**
 * Độ sâu của mục lịch sử trong panel (054b D-3): số lần đã đi tiếp bằng link cha / dòng sub-issue trong panel (`push`) kể từ mục mở panel.
 * Mục mở panel có độ sâu 0 (vắng = 0). Đóng panel lùi đúng số mục này + 1 để về danh sách.
 */
export const PANEL_DEPTH = "issuePanelDepth";

export interface IssuePanelNavOptions {
  /** Panel đang mở: điều hướng `replace` (không thêm lịch sử), giữ nguyên state của mục hiện tại (cờ, search lúc mở, độ sâu) (112 D-3, D-4). */
  readonly panelOpen?: boolean;
  /**
   * Cùng `panelOpen`: đi tiếp trong panel bằng khối quan hệ (054b D-3): **`push`** (Back về issue trước), mục mới giữ cờ và search lúc mở
   * của mục hiện tại, độ sâu + 1. Bỏ qua khi panel chưa mở.
   */
  readonly push?: boolean;
}

/** Độ sâu của mục lịch sử (054b): số nguyên ≥ 0 trong state, còn lại (vắng, sai kiểu) là 0. */
export function panelDepth(entryState: Readonly<Record<string, unknown>>): number {
  const depth = entryState[PANEL_DEPTH];
  return typeof depth === "number" && Number.isInteger(depth) && depth > 0 ? depth : 0;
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
 * mục hiện tại (cờ và search lúc mở, độ sâu, hoặc không cờ), nên Esc/nút Đóng vẫn về danh sách như cách panel được mở (112 D-3; như j/k, 027 AC-19).
 * Panel đang mở + `push` (054b, link cha / dòng sub-issue trong panel): `push`, giữ cờ + search lúc mở, độ sâu + 1; Back về issue trước.
 */
export function issuePanelNav<S extends object>(list: IssuePanelList, search: S, id: string, { panelOpen = false, push = false }: IssuePanelNavOptions = {}) {
  const opened = withoutIssue(search);
  const deeper = panelOpen && push;
  return {
    to: list,
    search: { ...search, issue: id },
    // `unmaskOnReload` phải nằm trong mask: router chỉ đọc nó từ vị trí đã che khi ghi `__tempKey` vào history (kiểm chứng e2e AC-10).
    mask: { to: "/issues/$id" as const, params: { id }, unmaskOnReload: true },
    unmaskOnReload: true,
    // Vẫn ở danh sách đó: router không được cuộn trang về đầu (mặc định mỗi lần điều hướng). Vị trí cuộn do `usePanelLayout` giữ (192).
    resetScroll: false as const,
    ...(panelOpen && !deeper ? { replace: true as const } : {}),
    // Kiểu `HistoryState` của TanStack không mở rộng được từ đây (gói history không resolve được); ép kiểu ở một chỗ này.
    // Panel đang mở: giữ nguyên state của mục hiện tại. Không thêm cờ vào mục không có cờ (panel mở bằng URL gõ `/?issue=X`, 031 AC-11),
    // để đóng panel vẫn `replace` chứ không lùi lịch sử ra khỏi app.
    // Đi tiếp trong panel (054b): mục mới chép state của mục hiện tại (cờ, search lúc mở) và tăng độ sâu.
    // Mở panel: mục mới độ sâu 0 (bỏ độ sâu có thể còn trong state của mục danh sách).
    state: ((prev: Record<string, unknown>) => {
      if (deeper) return { ...prev, [PANEL_DEPTH]: panelDepth(prev) + 1 };
      if (panelOpen) return prev;
      const { [PANEL_DEPTH]: _depth, ...rest } = prev;
      return { ...rest, [PANEL_HISTORY_FLAG]: true, [PANEL_OPENED_SEARCH]: opened };
    }) as never,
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

/** Cách đóng panel (054b D-3): lùi `steps` mục lịch sử; hoặc lùi `backFirst` mục rồi bỏ `issue` khỏi search bằng `replace`. */
export type PanelCloseStrategy = { readonly kind: "back"; readonly steps: number } | { readonly kind: "replace"; readonly backFirst: number };

/**
 * Cách đóng panel (112 D-4, AC-16; 054b D-3, AC-12): Esc / nút Đóng luôn đóng hẳn về danh sách, ở mọi độ sâu.
 * - Mục hiện tại thuộc chuỗi do việc mở panel tạo ra (có cờ) và search của danh sách không đổi từ lúc mở → `back`, lùi `độ sâu + 1` mục
 *   (về đúng mục danh sách trước khi mở; Back sau đó về mục trước nữa, như 027 AC-8).
 * - Có cờ nhưng bộ lọc/ô tìm đã đổi → `replace`, lùi `độ sâu` mục về mục mở panel rồi bỏ `issue` bằng `replace` (giữ bộ lọc hiện tại).
 * - Không cờ (panel mở bằng URL gõ `/?issue=X`) → `replace` tại chỗ (`backFirst: 0`), không lùi ra khỏi app.
 * Mục có cờ mà thiếu search lúc mở thì coi như không đổi (như 027). Độ sâu 0 cho kết quả như 112.
 */
export function closeStrategy(entryState: Readonly<Record<string, unknown>>, currentSearch: object): PanelCloseStrategy {
  if (entryState[PANEL_HISTORY_FLAG] !== true) return { kind: "replace", backFirst: 0 };
  const depth = panelDepth(entryState);
  const opened = entryState[PANEL_OPENED_SEARCH];
  const unchanged = opened === undefined || opened === null || typeof opened !== "object" || sameListSearch(opened, currentSearch);
  return unchanged ? { kind: "back", steps: depth + 1 } : { kind: "replace", backFirst: depth };
}
