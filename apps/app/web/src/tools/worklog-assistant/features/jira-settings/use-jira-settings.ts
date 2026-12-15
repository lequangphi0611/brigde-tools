import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteJiraLink,
  fetchJiraLinks,
  fetchJiraSettings,
  jiraLinksQueryKey,
  jiraSettingsQueryKey,
  JiraSettingsCallError,
  postJiraCheck,
  putJiraBaseUrl,
  type JiraLinkRow,
  type JiraSettingsDto,
  type RemoveLinkOutcome,
} from "./api.ts";
import type { JiraFlavor } from "../../shared/jira-flavor.ts";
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

/**
 * Lưu địa chỉ + loại (`PUT …/admin/jira { baseUrl, flavor }`): xong (thành công hay lỗi) tải lại query của tool (cài đặt, loại Jira,
 * trạng thái trang tool).
 */
export function useSaveJiraBaseUrl() {
  const client = useQueryClient();
  return useMutation<JiraSettingsDto, Error, { readonly baseUrl: string; readonly flavor: JiraFlavor }>({
    mutationFn: ({ baseUrl, flavor }) => putJiraBaseUrl(baseUrl, flavor),
    onSettled: async () => {
      // Tiền tố của tool: tải lại cài đặt, loại Jira (`["worklog-assistant", "jira-flavor"]`) và trạng thái trang tool (`["worklog-assistant", "setup"]`).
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

/** Liên kết Jira của thành viên (`GET …/admin/links`, chỉ admin; trang này chỉ admin mở). Tải lại khi quay lại cửa sổ. */
export function useJiraLinks() {
  return useQuery({
    queryKey: jiraLinksQueryKey,
    queryFn: async ({ signal }): Promise<readonly JiraLinkRow[]> => {
      const r = await fetchJiraLinks(signal);
      if (r.kind !== "ok" || r.data === null) throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Gỡ liên kết (`DELETE …/admin/links/:userId`, xoá luôn token của người đó). Không ném; xong thì tải lại query của tool (danh sách, kết nối). */
export function useRemoveJiraLink() {
  const client = useQueryClient();
  return useMutation<RemoveLinkOutcome, never, number>({
    mutationFn: (userId) => deleteJiraLink(userId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [jiraLinksQueryKey[0]] });
    },
  });
}
