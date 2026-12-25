import { useQuery } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import type { ProjectMappingDto } from "../../shared/project-mapping-dto.ts";
import { loadRules, worklogRulesQueryKey } from "./api.ts";

/** Dòng dự án của bộ rule đang dùng (`GET /rules`), đọc khi nơi dùng được mở (191 B1). Chưa đọc được hay chưa có bộ → `null`. */
export function useActiveRuleRows(): readonly ProjectMappingDto[] | null {
  const query = useQuery({
    queryKey: worklogRulesQueryKey,
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout(loadRules, signal);
      if (r.kind !== "ok" || r.data === undefined) throw new Error("rules load failed");
      return r.data.ruleSet?.rows ?? null;
    },
    gcTime: 0,
    staleTime: Infinity,
    refetchOnMount: "always",
    retry: false,
  });
  return query.data ?? null;
}
