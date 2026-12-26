import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";
import { restoreScroll } from "../../../../shared/lib/restore-scroll.ts";
import type { IssuePanelList } from "./issue-panel-nav.ts";
import { rowLinkOf } from "./panel-focus.ts";

/**
 * Chỗ đang đọc khi rời panel sang trang đầy đủ (192): Back về panel, hay bấm link danh sách ở đường dẫn, thì danh sách đứng lại đúng chỗ.
 */
export interface ReadingSpot {
  readonly list: IssuePanelList;
  /** Bộ lọc của danh sách (search không có `issue`). */
  readonly search: Readonly<Record<string, unknown>>;
  readonly issueId: string;
  readonly y: number;
  /** Mép trên của dòng trên màn hình; `null` khi dòng không trong tầm nhìn. Danh sách rộng hay hẹp thì dòng vẫn đứng ở đó. */
  readonly rowTop: number | null;
}

export interface ReadingReturn {
  readonly spot: ReadingSpot;
  /** Chỗ cuộn của ruột panel. */
  readonly panelTop: number;
  /** "Đánh dấu chưa đọc" đang giữ (AC-9): về panel thì không tự đánh dấu đã đọc. */
  readonly keptUnread: boolean;
}

/** Theo khoá của mục lịch sử chứa panel; chỉ ở bộ nhớ (tải lại trang là quên), bỏ khi đăng xuất hay đăng nhập. */
const returns = new Map<string, ReadingReturn>();
onSignOut(() => returns.clear());
onSignIn(() => returns.clear());

export function entryKeyOf(state: unknown): string | null {
  const s = state as { readonly __TSR_key?: unknown; readonly key?: unknown } | null | undefined;
  const key = s?.__TSR_key ?? s?.key;
  return typeof key === "string" ? key : null;
}

export const rememberReading = (entryKey: string, value: ReadingReturn): void => void returns.set(entryKey, value);
export const forgetReading = (entryKey: string): void => void returns.delete(entryKey);

export function recallReading(entryKey: string | null, issueId: string): ReadingReturn | null {
  const found = entryKey === null ? undefined : returns.get(entryKey);
  return found?.spot.issueId === issueId ? found : null;
}

/** Người xem vừa đổi đã đọc / chưa đọc (ở trang đầy đủ): lần về panel theo ý mới nhất. */
export function noteReadingUnread(issueId: string, keptUnread: boolean): void {
  for (const [key, value] of returns) if (value.spot.issueId === issueId) returns.set(key, { ...value, keptUnread });
}

/** Khoá bắt đầu bằng `issuePanel`: `nav-memory` không đem nó sang mục lịch sử khác. */
const SPOT = "issuePanelReturn";

export const spotState = (spot: ReadingSpot): object => ({ [SPOT]: spot });

export function readingSpotOf(state: unknown): ReadingSpot | null {
  const spot = (state as { readonly [SPOT]?: Partial<ReadingSpot> } | null | undefined)?.[SPOT];
  return typeof spot?.issueId === "string" && typeof spot.y === "number" ? (spot as ReadingSpot) : null;
}

const rowOf = (issueId: string): HTMLElement | null => rowLinkOf(document, issueId)?.closest<HTMLElement>("[data-issue-id]") ?? null;

export function captureSpot(list: IssuePanelList, search: Readonly<Record<string, unknown>>, issueId: string): ReadingSpot {
  const rect = rowOf(issueId)?.getBoundingClientRect();
  const seen = rect !== undefined && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
  return { list, search, issueId, y: window.scrollY, rowTop: seen ? rect.top : null };
}

/** Đặt lại chỗ cuộn của danh sách khi dòng đã hiện; dòng không còn (lọc đổi) thì về `y` cũ. */
export function restoreListSpot(spot: ReadingSpot): void {
  restoreScroll(() => {
    const row = rowOf(spot.issueId);
    if (row === null) return null;
    return spot.rowTop === null ? spot.y : window.scrollY + row.getBoundingClientRect().top - spot.rowTop;
  }, spot.y);
}
