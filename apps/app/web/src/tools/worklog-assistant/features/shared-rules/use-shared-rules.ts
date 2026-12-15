import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import type { SharedRuleSetDto, SharedRuleSetSummaryDto } from "../../shared/shared-rule-set-dto.ts";
import { ruleSetsQueryKey } from "../rules/index.ts";
import { loadSharedRuleSets, sharedRuleSetsQueryKey } from "./api.ts";
import { refetchSharedRuleSet, sharedRuleSetQueryOptions } from "./shared-rule-set-query.ts";

export { SharedRuleSetGone } from "./shared-rule-set-query.ts";

/** Danh sách bộ được share: query thường (tải lại khi focus), `gcTime: 0` (mở lại trang luôn tải mới). */
export function useSharedRuleSets() {
  return useQuery<readonly SharedRuleSetSummaryDto[]>({
    queryKey: sharedRuleSetsQueryKey,
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout(loadSharedRuleSets, signal);
      if (r.kind !== "ok" || r.data === undefined) throw new Error("shared rule sets load failed");
      return r.data;
    },
    gcTime: 0,
    retry: false,
  });
}

/**
 * Chi tiết một bộ được share: query **tắt** (`sharedRuleSetQueryOptions`, luồng đẩy không tải lại được), tải một lần khi dựng bằng
 * `refetch`. Đang tải lần đầu: `isPending` và chưa có `data`/`error` → trang hiện "đang tải".
 */
export function useSharedRuleSet(id: number) {
  const query = useQuery<SharedRuleSetDto>(sharedRuleSetQueryOptions(id));
  const { refetch } = query;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  return query;
}

/**
 * Sau copy `share_changed` / `404`: tải lại danh sách (query bật, `invalidateQueries`) và, khi đang xem chi tiết `detailId`, tải lại chi
 * tiết một cách tường minh (`refetchSharedRuleSet`: query tắt không theo `invalidateQueries`).
 */
export function useRefreshShared(detailId: number | null) {
  const client = useQueryClient();
  return async (): Promise<void> => {
    await Promise.all([client.invalidateQueries({ queryKey: sharedRuleSetsQueryKey }), detailId === null ? undefined : refetchSharedRuleSet(client, detailId)]);
  };
}

/** Sau copy `201`: đợi danh sách bộ của mình tải lại rồi mới mở trang bộ rule (bộ mới có trong danh sách). */
export function useRefreshOwnSets() {
  const client = useQueryClient();
  return (): Promise<void> => client.invalidateQueries({ queryKey: ruleSetsQueryKey });
}
