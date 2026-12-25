import { useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";
import { pollIntervalMs, useFeedStatus } from "../../../../shared/api/change-feed/index.ts";
import { fetchLatest, memoLatestQueryKey } from "./api.ts";
import { mergeWritten, type Latest, type Memo } from "./memo-run-logic.ts";

export const latestKeyOf = (username: string | null): QueryKey => [...memoLatestQueryKey, username];

/**
 * Memo mới nhất của người xem (`GET …/memos/latest`, server chỉ đọc bộ nhớ và DB). Tải lại theo luồng đẩy (`slack-catchup.memo`) và khi quay
 * lại cửa sổ; poll dự phòng chỉ khi đang có memo chạy. `gcTime: 0`: quay lại trang là đọc mới, không loé bản cũ.
 */
export function useMemoLatest(username: string | null) {
  const feedStatus = useFeedStatus();
  return useQuery({
    queryKey: latestKeyOf(username),
    queryFn: async ({ signal }): Promise<Latest> => {
      const r = await fetchLatest(signal);
      if (r.kind !== "ok") throw new Error("load failed");
      return r.data;
    },
    enabled: username !== null,
    gcTime: 0,
    refetchInterval: (query) => (query.state.data?.memo?.status === "running" || query.state.data?.busy === true ? pollIntervalMs(feedStatus) : false),
  });
}

/** Đọc lại sau một lần ghi: huỷ lượt đang tải (có thể đã được trả lời trước lần ghi) rồi tải mới. */
export async function reloadLatest(client: QueryClient, key: QueryKey): Promise<void> {
  await client.cancelQueries({ queryKey: key, exact: true });
  await client.invalidateQueries({ queryKey: key, exact: true });
}

/** Vá cache bằng memo trong response của lần ghi (lần đọc lại có thể lỗi), rồi đọc lại. */
export function useApplyMemo(username: string | null): (memo: Memo) => Promise<void> {
  const client = useQueryClient();
  return useCallback(
    async (memo: Memo) => {
      const key = latestKeyOf(username);
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<Latest>(key, (current) => mergeWritten(current, memo));
      void client.invalidateQueries({ queryKey: key, exact: true });
    },
    [client, username],
  );
}
