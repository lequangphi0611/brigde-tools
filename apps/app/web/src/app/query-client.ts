import { QueryClient } from "@tanstack/react-query";

/**
 * Mặc định cho cả app: không tự thử lại khi lỗi (màn hình tự báo lỗi và có nút "Thử lại"; chu kỳ tự cập nhật lo phần còn lại),
 * dữ liệu coi như cũ ngay (tải lại khi quay lại tab).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 0, refetchOnWindowFocus: true },
    mutations: { retry: false },
  },
});
