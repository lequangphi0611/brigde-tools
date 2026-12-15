import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import type { SharedRuleSetDto, SharedRuleSetSummaryDto } from "../../shared/shared-rule-set-dto.ts";
import { ruleSetsQueryKey } from "../rules/index.ts";
import { loadSharedRuleSet, loadSharedRuleSets, sharedRuleSetQueryKey, sharedRuleSetsQueryKey } from "./api.ts";

/** Chi tiết trả `404 not_found` (tắt share, xoá bộ, bộ của chính mình, không có). */
export class SharedRuleSetGone extends Error {
  constructor() {
    super("shared rule set not found");
    this.name = "SharedRuleSetGone";
  }
}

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
 * Chi tiết một bộ được share. Tải một lần khi dựng rồi **không tự tải lại** (focus cửa sổ, mạng lại, dựng lại khi còn cache): trang đang
 * xem phiên bản nào thì "Copy" gửi đúng phiên bản đó, để server báo `share_changed` / `404` khi bản share đã đổi (100 AC-4/AC-5). Chỉ tải
 * lại khi `invalidateQueries` (sau copy `409 share_changed` / `404`) hoặc "Thử lại".
 */
export function useSharedRuleSet(id: number) {
  return useQuery<SharedRuleSetDto>({
    queryKey: sharedRuleSetQueryKey(id),
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout((s) => loadSharedRuleSet(id, s), signal);
      if (r.kind === "not_found") throw new SharedRuleSetGone();
      if (r.kind !== "ok" || r.data === undefined) throw new Error("shared rule set load failed");
      return r.data;
    },
    gcTime: 0,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    refetchInterval: false,
  });
}

/** Sau copy `share_changed` / `404`: tải lại danh sách và chi tiết đang mở (khoá chi tiết bắt đầu bằng khoá danh sách). */
export function useRefreshShared() {
  const client = useQueryClient();
  return (): Promise<void> => client.invalidateQueries({ queryKey: sharedRuleSetsQueryKey });
}

/** Sau copy `201`: đợi danh sách bộ của mình tải lại rồi mới mở trang bộ rule (bộ mới có trong danh sách). */
export function useRefreshOwnSets() {
  const client = useQueryClient();
  return (): Promise<void> => client.invalidateQueries({ queryKey: ruleSetsQueryKey });
}
