import { useQuery } from "@tanstack/react-query";
import { dayDraftsQueryKey, fetchDayDrafts, type DayDraftsRead } from "./api.ts";

/**
 * Nháp chưa log của ngày đang xem (130 D-5): đọc DB của app, không gọi Jira, nên query **bật** như query rẻ khác (tải lại khi focus và theo
 * luồng đẩy); `gcTime: 0` để mở lại trang luôn đọc mới. Chưa biết ngày (`null`) → không đọc. Chỉ đọc, không bao giờ ghi nháp.
 */
export function useDayDrafts(date: string | null) {
  const query = useQuery<DayDraftsRead>({
    queryKey: dayDraftsQueryKey(date ?? ""),
    queryFn: ({ signal }) => fetchDayDrafts(date ?? "", signal),
    enabled: date !== null,
    gcTime: 0,
    retry: false,
  });
  const { refetch } = query;
  return {
    read: date === null ? undefined : query.data,
    /** "Thử lại" của câu lỗi trong khối. */
    reread: () => void refetch(),
  };
}
