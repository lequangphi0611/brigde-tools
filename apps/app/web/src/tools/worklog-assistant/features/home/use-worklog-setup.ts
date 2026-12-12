import { useQuery } from "@tanstack/react-query";
import { fetchWorklogSetup, worklogSetupQueryKey, type WorklogSetupDto } from "./api.ts";

/** Trạng thái tool (`GET /api/worklog-assistant/setup`). Không có chủ đề đẩy ở 088: tải lại khi quay lại cửa sổ (mặc định của app). */
export function useWorklogSetup() {
  return useQuery({
    queryKey: worklogSetupQueryKey,
    queryFn: async ({ signal }): Promise<WorklogSetupDto> => {
      const r = await fetchWorklogSetup(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}
