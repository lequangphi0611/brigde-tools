/**
 * "Sửa và log" ở trang ngày (192): ở màn hẹp đưa thẳng tới khối Nháp thay vì khung chat đứng trên nó. Dấu nằm trên mục lịch sử mở trang,
 * dùng một lần; URL không đổi.
 */
declare module "@tanstack/react-router" {
  interface HistoryState {
    worklogBoardFocus?: boolean;
  }
}

/** Màn một cột của trang soạn (khớp `WorklogChatPage.module.css`). */
export const SINGLE_COLUMN_QUERY = "(max-width: 1099px)";

interface HistoryEntry {
  readonly state: unknown;
  replaceState(state: unknown, unused: string): void;
}

/** Đọc rồi bỏ dấu: tải lại trang hay Back về không nhảy lần nữa. */
export function takeBoardFocus(history: HistoryEntry): boolean {
  if (typeof history.state !== "object" || history.state === null) return false;
  const { worklogBoardFocus, ...rest } = history.state as Record<string, unknown>;
  if (worklogBoardFocus !== true) return false;
  history.replaceState(rest, "");
  return true;
}
