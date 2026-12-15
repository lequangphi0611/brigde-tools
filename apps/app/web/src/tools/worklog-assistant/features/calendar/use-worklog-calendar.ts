import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchWorklogCalendar, saveDayOff, worklogCalendarQueryKey, type CalendarQuery, type CalendarRead, type DayOffSaved } from "./api.ts";
import { worklogReminderQueryKey } from "../reminder/index.ts";
import { withDayOff } from "./calendar-logic.ts";

/**
 * Đọc lịch một kỳ (`GET /api/worklog-assistant/calendar`, 091 D-2, D-7). Mỗi lần đọc kỳ đã qua/đang chạy là một lần gọi Jira, nên đọc
 * **đúng một lần** mỗi khi mở trang, đổi kỳ hay chế độ (kể cả quay lại kỳ đã xem), bấm Làm mới hoặc Thử lại, và không bao giờ tự đọc lại
 * (như 090 `useWorklogDay`):
 * - query **tắt** (`enabled: false`): không tự tải khi mount/focus/reconnect; luồng đẩy 052 (kể cả tín hiệu sau `PUT`/`DELETE` ngày nghỉ)
 *   không tải lại query tắt; việc đọc do `refetch` gọi, một lần cho mỗi kỳ khi mount/đổi key;
 * - `gcTime: 0`: rời kỳ hay rời trang là bỏ kết quả, quay lại luôn đọc mới.
 */
export function useWorklogCalendar(query: CalendarQuery) {
  const queryKey = worklogCalendarQueryKey(query);
  const result = useQuery<CalendarRead>({
    queryKey,
    queryFn: ({ signal }) => fetchWorklogCalendar(query, signal),
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const { refetch } = result;
  const keyId = queryKey.join("\u0000");
  // Một lần đọc cho mỗi kỳ đang xem (mount, đổi `?month=`/`?week=`). Hiệu ứng của `useQuery` (nạp options mới) chạy trước hiệu ứng này.
  useEffect(() => {
    void refetch();
  }, [refetch, keyId]);
  return {
    queryKey,
    keyId,
    read: result.data,
    fetching: result.isFetching,
    /** Làm mới / Thử lại: đọc lại cùng kỳ. */
    reread: () => void refetch(),
  };
}

const DAY_OFF_MUTATION_KEY = ["worklog-assistant", "day-off"] as const;

interface DayOffVars {
  readonly date: string;
  /** Giá trị định lưu: `true` = đánh dấu nghỉ (`PUT`), `false` = bỏ (`DELETE`). */
  readonly dayOff: boolean;
  /** Query lịch đang hiện lúc bấm: sửa đúng dữ liệu đó khi lưu xong. */
  readonly queryKey: readonly unknown[];
  readonly keyId: string;
}

/**
 * Đánh dấu / bỏ ngày nghỉ (D-7). Thành công → sửa ngày đó **trong dữ liệu đang hiện** (`dayOff`, `status` theo `dayStatusOf`); **không**
 * invalidate lịch (092: chỉ invalidate query nhắc, rẻ), không đọc lại lịch (mỗi lần đọc là một lần gọi Jira; lệch luật chung "invalidateQueries" có chủ đích, mục UI "Ghi chú cho
 * implementer"). Lỗi → một câu lỗi chung, ô giữ nguyên; câu mất khi lần lưu sau thành công hoặc khi đọc lại kỳ. Nhiều ngày lưu song song
 * được: `saving` là các ngày đang lưu (chỉ nút của ngày đó vô hiệu).
 */
export function useDayOffToggle(queryKey: readonly unknown[], keyId: string) {
  const client = useQueryClient();
  const [error, setError] = useState<{ readonly date: string; readonly dayOff: boolean; readonly keyId: string } | null>(null);
  const mutation = useMutation<DayOffSaved, Error, DayOffVars>({
    mutationKey: DAY_OFF_MUTATION_KEY,
    mutationFn: ({ date, dayOff }) => saveDayOff(date, dayOff),
    onSuccess: (saved, vars) => {
      client.setQueryData<CalendarRead>(vars.queryKey, (old) =>
        old?.kind === "ok" ? { kind: "ok", calendar: withDayOff(old.calendar, saved.date, saved.dayOff) } : old,
      );
      setError(null);
      // 092 D-8: số ngày thiếu (badge, banner, tiêu đề) đổi theo ngày nghỉ; query nhắc chỉ đọc bộ nhớ server, tải lại không đọc Jira.
      void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
    },
    onError: (_e, vars) => setError({ date: vars.date, dayOff: vars.dayOff, keyId: vars.keyId }),
  });
  const saving = useMutationState({
    filters: { mutationKey: DAY_OFF_MUTATION_KEY, status: "pending" },
    select: (m) => (m.state.variables as DayOffVars | undefined)?.date ?? "",
  });
  return {
    saving,
    /** Lỗi lưu của kỳ đang xem. */
    error: error !== null && error.keyId === keyId ? { date: error.date, dayOff: error.dayOff } : null,
    clearError: () => setError(null),
    toggle: (date: string, dayOff: boolean) => mutation.mutate({ date, dayOff, queryKey, keyId }),
  };
}
