import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  aiProviderQueryKey, aiSettingsQueryKey, AiSettingsCallError, deleteAppKey, fetchAiProvider, fetchAiSettings, fetchSharedKeyScope, postCheck, putAppKey, putBaseUrl,
  putProvider, putSharedKeyScope, sharedKeyScopeQueryKey,
  type AiProviderId, type AiProviderView, type AiSettingsView, type AppKeyBody, type CheckBody, type SharedKeyScopeView,
} from "./api.ts";
import type { CheckOutcome } from "../../ai-connection/ai-connection-types.ts";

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

/**
 * Provider AI của app (071): query con của `["admin", "ai-settings"]`, nên tải lại cùng lúc với cài đặt (focus/tab của `useAiSettings`,
 * chủ đề `admin.aiSettings`, mọi lần ghi của trang).
 */
export function useAiProvider() {
  return useQuery({
    queryKey: aiProviderQueryKey,
    queryFn: async ({ signal }): Promise<AiProviderView> => {
      const r = await fetchAiProvider(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Chọn provider (`PUT …/provider`): xong (thành công hay lỗi) tải lại cả trang (tiền tố `["admin", "ai-settings"]`) trước khi hết "đang gửi". */
export function useSelectProvider() {
  const client = useQueryClient();
  return useMutation<AiProviderView, Error, AiProviderId>({
    mutationFn: (provider) => putProvider(provider),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: aiSettingsQueryKey });
    },
  });
}

/**
 * Phạm vi key chung (115): query riêng (đang tải / lỗi tải chỉ trong khối của nó), con của `["admin", "ai-settings"]` nên tải lại cùng
 * cài đặt (focus/tab, chủ đề `admin.aiSettings`, mọi lần ghi của trang).
 */
export function useSharedKeyScope() {
  return useQuery({
    queryKey: sharedKeyScopeQueryKey,
    queryFn: async ({ signal }): Promise<SharedKeyScopeView> => {
      const r = await fetchSharedKeyScope(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Bật/tắt một tính năng (`PUT …/shared-key-scope`): xong (thành công hay lỗi) tải lại cả trang trước khi hết "đang lưu" (như provider). */
export function useSetSharedKeyScope() {
  const client = useQueryClient();
  return useMutation<SharedKeyScopeView, Error, { readonly feature: string; readonly shared: boolean }>({
    mutationFn: ({ feature, shared }) => putSharedKeyScope(feature, shared),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: aiSettingsQueryKey });
    },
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

export type { CheckOutcome } from "../../ai-connection/ai-connection-types.ts";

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
