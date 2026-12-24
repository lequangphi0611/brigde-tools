import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteWorkspace,
  fetchSourceSettings,
  postWorkspace,
  putDomain,
  putGatewayConfirmation,
  sourceSettingsQueryKey,
  type SettingsDto,
} from "./api.ts";
import type { RemoveOutcome } from "./source-settings-logic.ts";

/** Cấu hình đang lưu (`GET …/admin/settings`). Chưa có chủ đề đẩy: tab khác thấy thay đổi khi quay lại cửa sổ. */
export function useSourceSettings() {
  return useQuery({
    queryKey: sourceSettingsQueryKey,
    queryFn: async ({ signal }): Promise<SettingsDto> => {
      const r = await fetchSourceSettings(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Mọi lần ghi xong, kể cả lỗi, tải lại rồi mới gọi callback của nơi dùng (câu lỗi cần trạng thái mới, vd. dấu vân). */
function useSettingsWrite<T, V>(write: (vars: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation<T, Error, V>({
    mutationFn: write,
    onSettled: () => client.invalidateQueries({ queryKey: sourceSettingsQueryKey }),
  });
}

export const useSaveDomain = () => useSettingsWrite<SettingsDto, string>(putDomain);
export const useAddWorkspace = () =>
  useSettingsWrite<SettingsDto, { readonly name: string; readonly host: string }>(({ name, host }) => postWorkspace(name, host));
export const useRemoveWorkspace = () => useSettingsWrite<RemoveOutcome, number>(deleteWorkspace);
export const useConfirmGateway = () => useSettingsWrite<SettingsDto, string>(putGatewayConfirmation);
