import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteWorkspace,
  fetchSourceSettings,
  postWorkspace,
  putDomain,
  putGatewayConfirmation,
  sourceSettingsQueryKey,
  type RemoveResult,
  type SettingsDto,
} from "./api.ts";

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

/** Đọc cấu hình đang có trong cache, cho callback của lần ghi (prop lúc đó có thể chưa vẽ lại). */
export function useReadSettings(): () => SettingsDto | undefined {
  const client = useQueryClient();
  return () => client.getQueryData<SettingsDto>(sourceSettingsQueryKey);
}

/** Như trên, nhưng `undefined` khi lần tải lại sau lần ghi không thành công (cache còn là số liệu cũ). */
export function useReadFreshSettings(): () => SettingsDto | undefined {
  const client = useQueryClient();
  return () => {
    const state = client.getQueryState<SettingsDto>(sourceSettingsQueryKey);
    return state?.status === "success" && !state.isInvalidated ? state.data : undefined;
  };
}

/**
 * Response của lần ghi thành công đặt thẳng vào cache (GET sau đó lỗi thì màn vẫn đúng). Mọi lần ghi xong, kể cả lỗi, tải lại rồi mới gọi callback
 * của nơi dùng. Lúc callback chạy cache đã mới nhưng component có thể chưa vẽ lại: cần trạng thái mới thì đọc bằng `useReadSettings`.
 */
function useSettingsWrite<T, V>(write: (vars: V) => Promise<T>, viewOf: (result: T) => SettingsDto | null) {
  const client = useQueryClient();
  return useMutation<T, Error, V>({
    mutationFn: write,
    // Mất mạng thì báo lỗi ngay; mặc định React Query giữ lệnh lại rồi tự gửi khi có mạng.
    networkMode: "always",
    onSuccess: (result) => {
      const view = viewOf(result);
      if (view !== null) client.setQueryData(sourceSettingsQueryKey, view);
    },
    onSettled: () => client.invalidateQueries({ queryKey: sourceSettingsQueryKey }),
  });
}

const whole = (view: SettingsDto): SettingsDto => view;

export const useSaveDomain = () => useSettingsWrite<SettingsDto, string>(putDomain, whole);
export const useAddWorkspace = () =>
  useSettingsWrite<SettingsDto, { readonly name: string; readonly host: string }>(({ name, host }) => postWorkspace(name, host), whole);
export const useRemoveWorkspace = () => useSettingsWrite<RemoveResult, Parameters<typeof deleteWorkspace>[0]>(deleteWorkspace, (r) => r.view);
export const useConfirmGateway = () => useSettingsWrite<SettingsDto, string>(putGatewayConfirmation, whole);
