import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pollIntervalMs, useFeedStatus } from "../../../../shared/api/change-feed/index.ts";
import { toPolled, type Loaded, type Polled } from "../../../../shared/api/polled.ts";
import { polledQueryFn } from "../../../../shared/api/use-polled-query.ts";
import type { Memo } from "../../shared/memo.ts";
import { fetchMemo, fetchMemos, memoListQueryKey, memoQueryKey } from "./api.ts";
import { isMemoId, type MemoRead } from "./memo-reader-logic.ts";

/*
 * Hai query bật, tải lại theo chủ đề `slack-catchup.memo` và khi quay lại cửa sổ; poll dự phòng chỉ khi có memo đang chạy. `gcTime: 0`:
 * nội dung không nằm lại trong bộ nhớ sau khi rời trang. 404 thay dữ liệu đang có (memo vừa bị xoá); lỗi khác thì giữ.
 */

export function useMemoList(username: string | null): { readonly value: Polled<readonly Memo[]>; readonly retry: () => void } {
  const client = useQueryClient();
  const feedStatus = useFeedStatus();
  const queryKey = [...memoListQueryKey, username];
  const query = useQuery<Loaded<readonly Memo[]>>({
    queryKey,
    queryFn: polledQueryFn(fetchMemos),
    enabled: username !== null,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.kind === "ok" && q.state.data.data.some((m) => m.status === "running") ? pollIntervalMs(feedStatus) : false),
  });
  return { value: toPolled(query.data, query.isError), retry: () => void client.resetQueries({ queryKey, exact: true }) };
}

export function useMemoRead(username: string | null, id: string): { readonly value: Polled<MemoRead>; readonly retry: () => void } {
  const client = useQueryClient();
  const feedStatus = useFeedStatus();
  const queryKey = [...memoQueryKey, id, username];
  const known = isMemoId(id);
  const query = useQuery<Loaded<MemoRead>>({
    queryKey,
    queryFn: polledQueryFn((signal) => fetchMemo(id, signal)),
    enabled: known && username !== null,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.kind === "ok" && q.state.data.data.memo.status === "running" ? pollIntervalMs(feedStatus) : false),
  });
  return { value: known ? toPolled(query.data, query.isError) : { state: "not_found" }, retry: () => void client.resetQueries({ queryKey, exact: true }) };
}
