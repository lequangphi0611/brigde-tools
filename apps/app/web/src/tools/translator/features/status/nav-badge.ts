import type { NavBadge } from "../../../../shared/router/tool-definition.ts";

/**
 * Huy hiệu sidebar từ danh sách vấn đề của `GET /api/status/summary` (thuần). `null` = chưa có dữ liệu hoặc lỗi tải
 * summary: không hiện huy hiệu (sidebar không báo lỗi tải).
 */
export function navBadge(problems: readonly string[] | null): NavBadge | null {
  if (problems === null || problems.length === 0) return null;
  return { count: problems.length, description: `${problems.length} vấn đề cần xem` };
}
