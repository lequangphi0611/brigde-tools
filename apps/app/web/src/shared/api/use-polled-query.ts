import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { FetchResult } from "./get-json.ts";
import { loadWithTimeout, REFRESH_INTERVAL_MS, toPolled, type Loaded, type Polled } from "./polled.ts";

class LoadFailed extends Error {}

/**
 * Dữ liệu của màn hình đang mở, tự cập nhật mỗi `REFRESH_INTERVAL_MS` khi tab hiện (TanStack Query: dừng khi tab ẩn,
 * tải lại ngay khi hiện lại, giữ nguyên tham chiếu khi JSON không đổi). Ngữ nghĩa trạng thái: `toPolled`.
 * `retry` đưa query về trạng thái đầu (`loading`) rồi tải lại.
 */
export function usePolledQuery<T>(queryKey: QueryKey, load: (signal: AbortSignal) => Promise<FetchResult<T>>): { value: Polled<T>; retry: () => void } {
  const client = useQueryClient();
  const query = useQuery<Loaded<T>>({
    queryKey,
    queryFn: async ({ signal }) => {
      const result = await loadWithTimeout(load, signal);
      if (result.kind === "error") throw new LoadFailed();
      return result;
    },
    refetchInterval: REFRESH_INTERVAL_MS,
  });
  const retry = (): void => void client.resetQueries({ queryKey, exact: true });
  return { value: toPolled(query.data, query.isError), retry };
}
