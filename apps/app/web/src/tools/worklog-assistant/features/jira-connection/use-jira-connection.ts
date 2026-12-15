import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteConnection,
  fetchConnection,
  jiraConnectionQueryKey,
  postConnectionCheck,
  putConnection,
  type CheckOutcome,
  type ConnectionData,
  type SaveInput,
  type SaveOutcome,
} from "./api.ts";
import { jiraFlavorQueryKey } from "../../shared/jira-flavor.ts";
import { checkNeedsReload } from "./connection-logic.ts";

/** Kết nối Jira của chính người dùng (`GET …/connection`). Không gọi Jira. Tải lại khi quay lại cửa sổ (như 088, không có chủ đề đẩy). */
export function useJiraConnection() {
  return useQuery<ConnectionData>({
    queryKey: jiraConnectionQueryKey,
    queryFn: ({ signal }) => fetchConnection(signal),
    refetchOnWindowFocus: true,
  });
}

/**
 * Lưu thông tin đăng nhập (`PUT …/connection`, gọi Jira một lần). PAT hay email + API token đọc qua `readInput` lúc gửi, không là biến
 * của mutation, để không nằm trong cache của React Query. Không ném; thành công thì tải lại kết nối (lưu thất bại không đổi gì phía
 * server); `flavor_mismatch` (102) tải lại loại Jira (form đổi theo loại mới) và kết nối (có thể đã thành "cần nhập lại").
 */
export function useSaveJiraToken(readInput: () => SaveInput) {
  const client = useQueryClient();
  return useMutation<SaveOutcome, never, void>({
    mutationFn: () => putConnection(readInput()),
    onSuccess: async (outcome) => {
      if (outcome.ok) await client.invalidateQueries({ queryKey: jiraConnectionQueryKey });
      else if (outcome.error === "flavor_mismatch") {
        await Promise.all([client.invalidateQueries({ queryKey: jiraFlavorQueryKey }), client.invalidateQueries({ queryKey: jiraConnectionQueryKey })]);
      }
    },
  });
}

/** Kiểm tra kết nối (`POST …/connection/check`). Không ném; tải lại khối khi trạng thái có thể đã đổi (401, `identity_changed`, 409 đua, `ok`). */
export function useCheckJiraConnection() {
  const client = useQueryClient();
  return useMutation<CheckOutcome, never, void>({
    mutationFn: () => postConnectionCheck(),
    onSuccess: async (outcome) => {
      if (checkNeedsReload(outcome)) await client.invalidateQueries({ queryKey: jiraConnectionQueryKey });
    },
  });
}

/** Xoá token (`DELETE …/connection`, liên kết giữ). Ném khi không thành công; xong (thành công hay lỗi) tải lại kết nối. */
export function useDeleteJiraToken() {
  const client = useQueryClient();
  return useMutation<void, Error, void>({
    mutationFn: async () => {
      if (!(await deleteConnection())) throw new Error("delete failed");
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: jiraConnectionQueryKey });
    },
  });
}
