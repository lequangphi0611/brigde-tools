import { useQuery } from "@tanstack/react-query";
import { fetchJiraFlavor, jiraFlavorQueryKey, type JiraFlavor } from "./jira-flavor.ts";

/** Loại Jira (`GET …/jira-flavor`, không gọi Jira). Tải lại khi quay lại cửa sổ; lưu địa chỉ/loại và `flavor_mismatch` invalidate key này. */
export function useJiraFlavor() {
  return useQuery({
    queryKey: jiraFlavorQueryKey,
    queryFn: async ({ signal }): Promise<JiraFlavor> => {
      const r = await fetchJiraFlavor(signal);
      if (r.kind !== "ok" || r.data === null) throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}
