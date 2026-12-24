import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { deleteToken, fetchConnections, postCheck, putToken, slackConnectionsQueryKey, type CheckOutcome, type DeleteOutcome, type SaveOutcome } from "./api.ts";
import type { ConnectionDto, ConnectionsDto } from "./slack-connections-logic.ts";

/** Kết nối Slack của chính người dùng (`GET …/connections`). Không gọi Slack. Tải lại khi quay lại cửa sổ (không có chủ đề đẩy). */
export function useSlackConnections() {
  return useQuery({
    queryKey: slackConnectionsQueryKey,
    queryFn: async ({ signal }): Promise<ConnectionsDto> => {
      const r = await fetchConnections(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    refetchOnWindowFocus: true,
  });
}

/** Đọc kết nối đang có trong cache (component có thể chưa vẽ lại). */
export function useReadConnection(): (workspaceId: number) => ConnectionDto | undefined {
  const client = useQueryClient();
  return (id) => client.getQueryData<ConnectionsDto>(slackConnectionsQueryKey)?.connections.find((c) => c.workspaceId === id);
}

/** Response của lần ghi đặt thẳng vào cache; workspace đã bị gỡ thì bỏ khỏi danh sách ngay, kể cả khi lần tải lại lỗi. */
function applyOutcome(client: QueryClient, workspaceId: number, outcome: SaveOutcome | CheckOutcome | DeleteOutcome): void {
  if (outcome.ok) client.setQueryData(slackConnectionsQueryKey, outcome.view);
  else if (outcome.code === "workspace_not_found") {
    client.setQueryData<ConnectionsDto>(slackConnectionsQueryKey, (old) => (old === undefined ? old : { connections: old.connections.filter((c) => c.workspaceId !== workspaceId) }));
  }
}

/** Mọi lần ghi không ném; xong (kể cả lỗi) tải lại rồi mới trả kết quả cho nơi gọi. */
function useConnectionWrite<T extends SaveOutcome | CheckOutcome | DeleteOutcome>(workspaceId: number, write: () => Promise<T>) {
  const client = useQueryClient();
  return useMutation<T, never, void>({
    mutationFn: write,
    // Mất mạng thì báo lỗi ngay; mặc định React Query giữ lệnh lại rồi tự gửi khi có mạng.
    networkMode: "always",
    onSuccess: (outcome) => applyOutcome(client, workspaceId, outcome),
    onSettled: () => client.invalidateQueries({ queryKey: slackConnectionsQueryKey }),
  });
}

/** Token đọc qua `readToken` lúc gửi, không là biến của mutation, để không nằm trong cache của React Query. */
export const useSaveToken = (workspaceId: number, readToken: () => string) => useConnectionWrite(workspaceId, () => putToken(workspaceId, readToken()));
export const useCheckToken = (workspaceId: number) => useConnectionWrite(workspaceId, () => postCheck(workspaceId));
export const useDeleteToken = (workspaceId: number) => useConnectionWrite(workspaceId, () => deleteToken(workspaceId));
