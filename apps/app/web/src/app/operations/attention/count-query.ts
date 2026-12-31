/** Câu hỏi số ở menu (227). Nằm ở phần chung của app, nên không import gì của trang. */
import { getJson } from "../../../shared/api/get-json.ts";
import { loadWithTimeout } from "../../../shared/api/polled.ts";
import type { AttentionCounts } from "./nav-badge.ts";

export const attentionCountQueryKey = ["admin", "attention-count"] as const;
/** Không có tín hiệu đẩy cho việc cần xử lý: trang và số ở menu tự hỏi lại theo nhịp này, và khi quay lại tab. */
export const ATTENTION_REFRESH_MS = 5 * 60_000;

export const attentionCountQuery = (enabled: boolean) => ({
  queryKey: attentionCountQueryKey,
  enabled,
  refetchInterval: ATTENTION_REFRESH_MS,
  // Mất mạng thì vẫn là một lần hỏi lỗi (giữ số gần nhất), không để TanStack tạm dừng.
  networkMode: "always" as const,
  refetchOnReconnect: true,
  queryFn: async ({ signal }: { readonly signal: AbortSignal }): Promise<AttentionCounts> => {
    const r = await loadWithTimeout((s) => getJson("/api/admin/attention/count", s, (json) => json as AttentionCounts), signal);
    if (r.kind !== "ok" || typeof r.data.count !== "number") throw new Error("load failed");
    return r.data;
  },
});
