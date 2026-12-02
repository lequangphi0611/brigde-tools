import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import { usePolledQuery } from "../../../../shared/api/use-polled-query.ts";
import { fetchStatusSummary, statusSummaryQueryKey } from "./api.ts";
import { navBadge } from "./nav-badge.ts";

/** Huy hiệu cảnh báo cạnh mục "Tình trạng" (009): `GET /api/status/summary` mỗi 3s. Lỗi tải (kể cả lỗi nền) → không huy hiệu. */
export function useStatusBadge(): NavBadge | null {
  const { value } = usePolledQuery(statusSummaryQueryKey, fetchStatusSummary);
  return navBadge(value.state === "ok" && !value.refreshError ? value.data.problems : null);
}
