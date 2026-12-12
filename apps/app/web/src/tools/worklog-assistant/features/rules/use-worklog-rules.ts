import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import { loadRules, saveRules, worklogRulesQueryKey, type RuleSetDto, type SaveRulesBody, type SaveRulesOutcome } from "./api.ts";

/**
 * Bộ rule của chính người dùng (`GET /rules`, 093 D-7). Query **bật** (dữ liệu cục bộ, rẻ, không gọi Jira): tải lại khi focus và khi luồng đẩy
 * nối lại là vô hại vì form của trang chỉ khởi tạo một lần từ dữ liệu đầu (`rulesReducer`). `gcTime: 0`: mở lại trang luôn khởi tạo form từ
 * một lần tải mới, không từ cache cũ của lần mở trước.
 */
export function useWorklogRules() {
  return useQuery<RuleSetDto | null>({
    queryKey: worklogRulesQueryKey,
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout(loadRules, signal);
      if (r.kind !== "ok" || r.data === undefined) throw new Error("rules load failed");
      return r.data.ruleSet;
    },
    gcTime: 0,
    retry: false,
  });
}

/** Lưu cả bộ (`PUT /rules`). Thành công thì tải lại query (rẻ); form của trang lấy bản server trả trong response, không đợi lần tải đó. */
export function useSaveWorklogRules() {
  const client = useQueryClient();
  return useMutation<SaveRulesOutcome, Error, SaveRulesBody>({
    mutationFn: (body) => saveRules(body),
    onSuccess: (outcome) => {
      if (outcome.kind === "saved") void client.invalidateQueries({ queryKey: worklogRulesQueryKey, exact: true });
    },
  });
}
