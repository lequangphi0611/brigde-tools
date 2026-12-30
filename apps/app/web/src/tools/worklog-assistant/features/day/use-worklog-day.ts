import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { fetchWorklogDay, worklogDayQueryKey, type DayRead } from "./api.ts";

/**
 * Đọc worklog một ngày (`GET /api/worklog-assistant/worklogs`, 090 D-7, D-8). Mỗi lần đọc là một lần gọi Jira, nên đọc **đúng một lần**
 * mỗi khi mở trang, đổi ngày (kể cả quay lại ngày đã xem), bấm Làm mới hoặc Thử lại, và không bao giờ tự đọc lại:
 * - query **tắt** (`enabled: false`): không tự tải khi mount/focus/reconnect, và luồng đẩy 052 không tải lại query tắt khi nó mở
 *   hoặc nối lại (nó tải lại mọi query đang bật); việc đọc do `read()` (= `refetch`) gọi, một lần cho mỗi ngày khi mount/đổi key;
 * - `gcTime: 0`: rời ngày hay rời trang là bỏ kết quả, quay lại luôn đọc mới (không hiện bản cũ của lần trước).
 */
export function useWorklogDay(date: string | undefined) {
  const query = useQuery<DayRead>({
    queryKey: worklogDayQueryKey(date),
    queryFn: ({ signal }) => fetchWorklogDay(date, signal),
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const { refetch } = query;
  // Một lần đọc cho mỗi ngày đang xem (mount, đổi `?date=`). Hiệu ứng của `useQuery` (nạp options mới) chạy trước hiệu ứng này.
  useEffect(() => {
    void refetch();
  }, [refetch, date]);
  return {
    read: query.data,
    fetching: query.isFetching,
    /** Làm mới / Thử lại: đọc lại cùng ngày (một lần gọi Jira). */
    reread: () => void refetch(),
    /** Như `reread` nhưng nhập vào lần đọc đang chạy, không thêm lời gọi Jira. */
    rereadJoin: () => void refetch({ cancelRefetch: false }),
  };
}
