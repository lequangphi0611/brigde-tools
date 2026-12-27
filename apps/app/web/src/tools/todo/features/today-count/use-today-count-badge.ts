import { useRouterState } from "@tanstack/react-router";
import { useFeedStatus } from "../../../../shared/api/change-feed/index.ts";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { useViewerName } from "../../../../shared/api/viewer-role.ts";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import { fetchTodayCount, todayCountQueryKey } from "./api.ts";
import { useBoardBusy } from "./board-busy.ts";
import { countEnabled, todayCountBadge } from "./today-count-logic.ts";

/**
 * Hook huy hiệu của mục "Todo" (`ToolNavItem.useBadge`, 196). Một chỗ hiện duy nhất là cache đếm: query tắt thì vẫn đọc số feature
 * `board` ghi vào. Lỗi tải giữ số gần nhất; chưa có số nào thì không vẽ.
 */
export function useTodayCountBadge(): NavBadge | null {
  const username = useViewerName();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const boardBusy = useBoardBusy();
  const feed = useFeedStatus();
  const { value } = usePolledQuery(todayCountQueryKey(username), fetchTodayCount, { enabled: countEnabled({ username, pathname, boardBusy, feed }) });
  return value.state === "ok" ? todayCountBadge(value.data.openCount) : null;
}
