import { keepPreviousData, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { FetchResult } from "./get-json.ts";
import { useFeedStatus } from "./change-feed/feed-status.ts";
import { pollIntervalMs } from "./change-feed/schedule.ts";
import { loadWithTimeout, toPolled, type Loaded, type Polled } from "./polled.ts";

class LoadFailed extends Error {}

/**
 * `queryFn` của `usePolledQuery` (timeout, lỗi → ném, 404 → `not_found`). Dùng chung với một `useQuery` khác khi cần
 * nạp trước đúng mục cache mà một `usePolledQuery` cùng key sẽ đọc (vd. Inbox hỏi tab Tất cả trước khi tự chuyển, 107b).
 */
export const polledQueryFn =
  <T>(load: (signal: AbortSignal) => Promise<FetchResult<T>>) =>
  async ({ signal }: { readonly signal: AbortSignal }): Promise<Loaded<T>> => {
    const result = await loadWithTimeout(load, signal);
    if (result.kind === "error") throw new LoadFailed();
    return result;
  };

/**
 * Dữ liệu của màn hình đang mở, cập nhật chính nhờ tín hiệu đẩy (052: `change-feed`, `invalidateQueries`); poll dự phòng mỗi 60 giây khi luồng đẩy mở,
 * 30 giây khi không (`pollIntervalMs`; TanStack Query: dừng khi tab ẩn, tải lại ngay khi hiện lại, giữ nguyên tham chiếu khi JSON không đổi). Ngữ nghĩa trạng thái: `toPolled`.
 * `retry` đưa query về trạng thái đầu (`loading`) rồi tải lại.
 * `keepPrevious`: khi query key đổi (đổi bộ lọc/tìm) vẫn giữ dữ liệu của key trước tới khi key mới tải xong;
 * `stale` báo đang hiện dữ liệu của key trước.
 */
export function usePolledQuery<T>(
  queryKey: QueryKey,
  load: (signal: AbortSignal) => Promise<FetchResult<T>>,
  options: { readonly keepPrevious?: boolean; readonly enabled?: boolean } = {},
): { value: Polled<T>; retry: () => void; stale: boolean; readonly updatedAt: number } {
  const client = useQueryClient();
  const feedStatus = useFeedStatus();
  const query = useQuery<Loaded<T>>({
    queryKey,
    queryFn: polledQueryFn(load),
    refetchInterval: pollIntervalMs(feedStatus),
    enabled: options.enabled ?? true,
    ...(options.keepPrevious ? { placeholderData: keepPreviousData } : {}),
  });
  const retry = (): void => void client.resetQueries({ queryKey, exact: true });
  return {
    value: toPolled(query.data, query.isError),
    retry,
    stale: query.isPlaceholderData,
    /** Giờ của lần tải thành công gần nhất. Getter: chỉ nơi đọc nó mới vẽ lại theo mỗi lượt poll. */
    get updatedAt() {
      return query.dataUpdatedAt;
    },
  };
}
