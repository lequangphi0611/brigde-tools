import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CheckBody, CheckOutcome, KeyBody } from "../ai-connection/ai-connection-types.ts";
import {
  AccountAiKeyCallError,
  accountAiKeyQueryKey,
  aiKeyInUseQueryKey,
  deleteAccountAiKey,
  fetchAccountAiKey,
  fetchAiKeyInUse,
  postAccountAiKeyCheck,
  putAccountAiKey,
  type AccountAiKeyView,
  type AiKeyInUse,
} from "./api.ts";

/** Tải lại `queryKey` khi quay lại cửa sổ/tab (mẫu 068). */
function useReloadOnFocus(queryKey: readonly unknown[]): void {
  const client = useQueryClient();
  useEffect(() => {
    const reload = (): void => {
      if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey });
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [client, queryKey]);
}

/** Key AI của chính người dùng (`GET /api/account/ai-key`, 073); tải lại khi quay lại cửa sổ/tab (mẫu 068). Không có chủ đề đẩy riêng. */
export function useAccountAiKey() {
  useReloadOnFocus(accountAiKeyQueryKey);
  return useQuery({
    queryKey: accountAiKeyQueryKey,
    queryFn: ({ signal }): Promise<AccountAiKeyView> => fetchAccountAiKey(signal),
    refetchOnWindowFocus: true,
  });
}

/**
 * Key đang dùng của các tool AI (`GET /api/account/ai-key/in-use`, 114): query riêng (lỗi tải chỉ ở phần tử của nó); tải lại khi quay lại
 * cửa sổ/tab và sau Lưu/Xoá key (`useKeyMutation`). Không có chủ đề đẩy riêng: admin đổi key của app thì trang thấy khi được focus lại.
 */
export function useAiKeyInUse() {
  useReloadOnFocus(aiKeyInUseQueryKey);
  return useQuery({
    queryKey: aiKeyInUseQueryKey,
    queryFn: ({ signal }): Promise<AiKeyInUse> => fetchAiKeyInUse(signal),
    refetchOnWindowFocus: true,
  });
}

/** Ghi key: xong (thành công hay lỗi) đều tải lại key đã lưu và key đang dùng (114), trước khi hết "đang gửi". */
function useKeyMutation<TVars>(fn: (vars: TVars) => Promise<AccountAiKeyView>) {
  const client = useQueryClient();
  return useMutation<AccountAiKeyView, Error, TVars>({
    mutationFn: fn,
    onSettled: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: accountAiKeyQueryKey }), client.invalidateQueries({ queryKey: aiKeyInUseQueryKey })]);
    },
  });
}

export const useSaveAccountAiKey = () => useKeyMutation((body: KeyBody) => putAccountAiKey(body));
export const useDeleteAccountAiKey = () => useKeyMutation((_: void) => deleteAccountAiKey());

/** `POST …/check`: không ném; 400 `invalid_token` và lỗi gọi app thành kết quả để trang hiện. Không lưu gì nên không tải lại. */
export function useAccountAiKeyCheck() {
  return useMutation<CheckOutcome, Error, CheckBody>({
    mutationFn: async (body) => {
      try {
        return await postAccountAiKeyCheck(body);
      } catch (e) {
        if (e instanceof AccountAiKeyCallError && e.code === "invalid_token") return { result: "invalid_token" };
        return { result: "app_error" };
      }
    },
  });
}
