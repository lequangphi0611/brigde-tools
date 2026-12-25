import { navFromState } from "../../../../shared/router/nav-from.ts";
import type { IssuePanelList } from "./issue-panel-nav.ts";

const KEPT_UNREAD = "keptUnread";

/**
 * History state của "Mở trang đầy đủ" từ panel (192): giữ "Đánh dấu chưa đọc" vừa bấm (AC-9), và mở từ Backlog thì ghi Backlog để đường dẫn
 * và menu sáng đúng mục.
 */
export function fullPageState(list: IssuePanelList, keptUnread: boolean): object {
  return { ...(list === "/backlog" ? navFromState(list) : {}), ...(keptUnread ? { [KEPT_UNREAD]: true } : {}) };
}

/** Trang đầy đủ được mở khi issue đang được giữ là chưa đọc. */
export const readKeptUnread = (state: unknown): boolean => (state as { readonly [KEPT_UNREAD]?: unknown } | null | undefined)?.[KEPT_UNREAD] === true;
