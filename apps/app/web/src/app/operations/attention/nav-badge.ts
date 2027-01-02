/** Huy hiệu của mục "Cần xử lý" (227). Nằm ở phần chung của app (menu), nên không import gì của trang. */
import type { NavBadge } from "../../../shared/router/tool-definition.ts";

export interface AttentionCounts {
  readonly count: number;
  readonly severe: number;
}

export function attentionBadge(counts: AttentionCounts | undefined): NavBadge | null {
  if (counts === undefined || counts.count === 0) return null;
  const { count, severe } = counts;
  const description = severe === 0 ? `${count} việc cần xem` : severe === count ? `${count} việc nên làm ngay` : `${count} việc cần xử lý, trong đó ${severe} việc nên làm ngay`;
  return { count, tone: severe > 0 ? "warning" : "info", description, ...(severe > 0 ? { urgent: `${severe} việc nên làm ngay` } : {}) };
}
