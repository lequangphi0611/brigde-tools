import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import { isRuleSetShareKey, loadRuleSetShare, ruleSetShareQueryKey, shareRuleSet, unshareRuleSet, type RuleSetShareViewDto } from "./api.ts";

/** `GET /rule-sets/:id/share` trả `404 not_found` (bộ vừa bị xoá ở nơi khác): khối hiện lỗi `not_found`, không nút. */
export class RuleSetShareGone extends Error {
  constructor() {
    super("rule set share not found");
    this.name = "RuleSetShareGone";
  }
}

const fetchShare = async (id: number, signal: AbortSignal | undefined): Promise<RuleSetShareViewDto> => {
  const r = await loadWithTimeout((s) => loadRuleSetShare(id, s), signal);
  if (r.kind === "not_found") throw new RuleSetShareGone();
  if (r.kind !== "ok" || r.data === undefined) throw new Error("rule set share load failed");
  return r.data;
};

/**
 * Trạng thái share của bộ đang xem (100, `GET /rule-sets/:id/share`). Query bật khi khối dựng, `gcTime: 0` (mở lại trang luôn tải mới),
 * không thử lại. Chỉ đọc: trang rule không gửi request ghi tự động (094/098).
 */
export function useRuleSetShare(id: number) {
  return useQuery<RuleSetShareViewDto>({
    queryKey: ruleSetShareQueryKey(id),
    queryFn: ({ signal }) => fetchShare(id, signal),
    gcTime: 0,
    retry: false,
  });
}

/** Tải lại trạng thái share của mọi bộ: sau lưu bộ (`saved`), đổi tên thành công, share / tắt share xong. */
export const refreshRuleSetShares = (client: QueryClient): Promise<void> => client.invalidateQueries({ predicate: (q) => isRuleSetShareKey(q.queryKey) });

/** "Share" / "Cập nhật bản share" và "Tắt share". Xong (kể cả `404`) thì đợi trạng thái share tải lại rồi mới trả. */
export function useRuleSetShareOps() {
  const client = useQueryClient();
  const share = useMutation({
    mutationFn: async (v: { readonly id: number; readonly version: number }) => {
      const r = await shareRuleSet(v.id, v.version);
      if (r.kind === "shared" || r.kind === "not_found") await refreshRuleSetShares(client);
      return r;
    },
  });
  const unshare = useMutation({
    mutationFn: async (id: number) => {
      const r = await unshareRuleSet(id);
      if (r !== "app_error") await refreshRuleSetShares(client);
      return r;
    },
  });
  return { share, unshare };
}
