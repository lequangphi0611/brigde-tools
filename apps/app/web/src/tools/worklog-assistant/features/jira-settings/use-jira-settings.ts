import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJiraSettings, jiraSettingsQueryKey, JiraSettingsCallError, postJiraCheck, putJiraBaseUrl, type JiraSettingsDto } from "./api.ts";
import type { CheckOutcome } from "./jira-settings-logic.ts";

/** Địa chỉ Jira đang lưu (`GET …/admin/jira`, chỉ admin); tải lại khi quay lại cửa sổ (mặc định của app). Mở trang không gọi Jira. */
export function useJiraSettings() {
  return useQuery({
    queryKey: jiraSettingsQueryKey,
    queryFn: async ({ signal }): Promise<JiraSettingsDto> => {
      const r = await fetchJiraSettings(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Lưu địa chỉ (`PUT …/admin/jira`): xong (thành công hay lỗi) tải lại query của tool (cài đặt + trạng thái trang tool). */
export function useSaveJiraBaseUrl() {
  const client = useQueryClient();
  return useMutation<JiraSettingsDto, Error, string>({
    mutationFn: (baseUrl) => putJiraBaseUrl(baseUrl),
    onSettled: async () => {
      // Tiền tố của tool: tải lại cả cài đặt lẫn trạng thái trang tool (`["worklog-assistant", "setup"]`).
      await client.invalidateQueries({ queryKey: [jiraSettingsQueryKey[0]] });
    },
  });
}

export type JiraCheckResponse = { readonly outcome: CheckOutcome } | { readonly urlError: { readonly code: string; readonly reason: string | undefined } };

/** `POST …/admin/jira/check` với địa chỉ trong ô: không ném; `invalid_jira_url` thành lỗi ô nhập, lỗi gọi app thành `app_error`. Không lưu gì nên không tải lại. */
export function useJiraCheck() {
  return useMutation<JiraCheckResponse, Error, string>({
    mutationFn: async (baseUrl) => {
      try {
        return { outcome: (await postJiraCheck(baseUrl)).result };
      } catch (e) {
        if (e instanceof JiraSettingsCallError && e.code === "invalid_jira_url") return { urlError: { code: e.code, reason: e.reason } };
        return { outcome: { kind: "app_error" } };
      }
    },
  });
}
