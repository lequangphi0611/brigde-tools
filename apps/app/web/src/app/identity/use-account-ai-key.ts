import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CheckBody, CheckOutcome, KeyBody } from "../ai-connection/ai-connection-types.ts";
import { AccountAiKeyCallError, accountAiKeyQueryKey, deleteAccountAiKey, fetchAccountAiKey, postAccountAiKeyCheck, putAccountAiKey, type AccountAiKeyView } from "./api.ts";

/** Key AI của chính người dùng (`GET /api/account/ai-key`, 073); tải lại khi quay lại cửa sổ/tab (mẫu 068). Không có chủ đề đẩy riêng. */
export function useAccountAiKey() {
  const client = useQueryClient();
  useEffect(() => {
    const reload = (): void => {
      if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey: accountAiKeyQueryKey });
    };
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [client]);
  return useQuery({
    queryKey: accountAiKeyQueryKey,
    queryFn: ({ signal }): Promise<AccountAiKeyView> => fetchAccountAiKey(signal),
    refetchOnWindowFocus: true,
  });
}

/** Ghi key: xong (thành công hay lỗi) đều tải lại cho đúng trạng thái đã lưu, trước khi hết "đang gửi". */
function useKeyMutation<TVars>(fn: (vars: TVars) => Promise<AccountAiKeyView>) {
  const client = useQueryClient();
  return useMutation<AccountAiKeyView, Error, TVars>({
    mutationFn: fn,
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: accountAiKeyQueryKey });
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
