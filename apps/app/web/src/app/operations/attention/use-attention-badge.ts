import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { getJson } from "../../../shared/api/get-json.ts";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import { useIsAdmin } from "../../../shared/api/viewer-role.ts";
import type { NavBadge } from "../../../shared/router/tool-definition.ts";
import { attentionBadge, type AttentionCounts } from "./nav-badge.ts";

export const attentionCountQueryKey = ["admin", "attention-count"] as const;
/** Không có tín hiệu đẩy cho việc cần xử lý: trang và số ở menu tự hỏi lại theo nhịp này, và khi quay lại tab. */
export const ATTENTION_REFRESH_MS = 5 * 60_000;

/**
 * Hook huy hiệu của mục "Cần xử lý" (`ToolNavItem.useBadge`, 227). Đang ở chính trang đó thì không hỏi riêng: trang đặt số theo
 * đúng thứ nó vừa hiện. Hỏi lỗi thì giữ số gần nhất.
 */
export function useAttentionBadge(): NavBadge | null {
  const isAdmin = useIsAdmin();
  const onPage = useRouterState({ select: (s) => s.location.pathname === "/admin/attention" });
  const { data } = useQuery({
    queryKey: attentionCountQueryKey,
    enabled: isAdmin && !onPage,
    refetchInterval: ATTENTION_REFRESH_MS,
    queryFn: async ({ signal }): Promise<AttentionCounts> => {
      const r = await loadWithTimeout((s) => getJson("/api/admin/attention/count", s, (json) => json as AttentionCounts), signal);
      if (r.kind !== "ok" || typeof r.data.count !== "number") throw new Error("load failed");
      return r.data;
    },
  });
  return isAdmin ? attentionBadge(data) : null;
}
