import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { aiSettingsQueryKey, AiSettingsCallError, deleteAppKey, fetchAiSettings, postCheck, putAppKey, putBaseUrl, type AiConnectionCheck, type AiSettingsView, type AppKeyBody, type CheckBody } from "./api.ts";
import type { AppCallFailure } from "./ai-settings-logic.ts";

/** Cài đặt AI dạng che (`GET /api/admin/ai-settings`); tải lại khi quay lại cửa sổ/tab (mẫu `use-members.ts`) và khi có chủ đề `admin.aiSettings`. */
export function useAiSettings() {
  const client = useQueryClient();
  useEffect(() => {
    const reload = (): void => {
      if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey: aiSettingsQueryKey });
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [client]);
  return useQuery({
    queryKey: aiSettingsQueryKey,
    queryFn: async ({ signal }): Promise<AiSettingsView> => {
      const r = await fetchAiSettings(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Ghi cài đặt: xong (thành công hay lỗi) đều tải lại trang cho đúng trạng thái đã lưu. */
function useSettingsMutation<TVars>(fn: (vars: TVars) => Promise<AiSettingsView>) {
  const client = useQueryClient();
  return useMutation<AiSettingsView, Error, TVars>({
    mutationFn: fn,
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: aiSettingsQueryKey });
    },
  });
}

export const useSaveBaseUrl = () => useSettingsMutation((baseUrl: string) => putBaseUrl(baseUrl));
export const useSaveAppKey = () => useSettingsMutation((body: AppKeyBody) => putAppKey(body));
export const useDeleteAppKey = () => useSettingsMutation((_: void) => deleteAppKey());

export type CheckOutcome = AiConnectionCheck | AppCallFailure | { readonly result: "invalid_token" };

/** `POST …/check` (068 D-2): không ném; 400 `invalid_token` và lỗi gọi app thành kết quả để trang hiện. Không lưu gì nên không tải lại. */
export function useConnectionCheck() {
  return useMutation<CheckOutcome, Error, CheckBody>({
    mutationFn: async (body) => {
      try {
        return await postCheck(body);
      } catch (e) {
        if (e instanceof AiSettingsCallError && e.code === "invalid_token") return { result: "invalid_token" };
        return { result: "app_error" };
      }
    },
  });
}
