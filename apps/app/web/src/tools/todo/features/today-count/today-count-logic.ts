import type { FeedStatus } from "../../../../shared/api/change-feed/index.ts";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";

/**
 * Luật của số ở mục "Todo" (196). Thuần. Feature này nằm trong phần chung mọi trang phải tải (199): không import gì của feature `board`.
 */

/** 0 việc thì không có huy hiệu. */
export const todayCountBadge = (openCount: number): NavBadge | null =>
  openCount === 0 ? null : { count: openCount, description: `Hôm nay còn ${openCount} việc chưa xong`, tone: "info", testId: "todo-nav-count" };

/**
 * Có hỏi route đếm không. Ở `/todo` (kể cả khi bảng chưa tải xong) và khi còn lệnh đang gửi thì số lấy từ bảng. Luồng đẩy còn đang nối
 * thì chờ: lần mở đầu tiên tải lại mọi query đang bật, hỏi trước đó là thành hai request.
 */
export const countEnabled = ({ username, pathname, boardBusy, feed }: { readonly username: string | null; readonly pathname: string; readonly boardBusy: boolean; readonly feed: FeedStatus }): boolean =>
  username !== null && pathname.replace(/\/+$/, "") !== "/todo" && !boardBusy && feed !== "connecting";
