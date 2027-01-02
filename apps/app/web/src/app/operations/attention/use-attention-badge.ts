import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useIsAdmin } from "../../../shared/api/viewer-role.ts";
import type { NavBadge } from "../../../shared/router/tool-definition.ts";
import { attentionCountQuery } from "./count-query.ts";
import { attentionBadge } from "./nav-badge.ts";

/**
 * Hook huy hiệu của mục "Cần xử lý" (`ToolNavItem.useBadge`, 227). Đang ở chính trang đó thì không hỏi riêng: trang đặt số theo
 * đúng thứ nó vừa hiện. Hỏi lỗi thì giữ số gần nhất.
 */
export function useAttentionBadge(): NavBadge | null {
  const isAdmin = useIsAdmin();
  const onPage = useRouterState({ select: (s) => s.location.pathname === "/admin/attention" });
  const { data } = useQuery(attentionCountQuery(isAdmin && !onPage));
  return isAdmin ? attentionBadge(data) : null;
}
