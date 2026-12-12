import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadWithTimeout } from "../../../../shared/api/polled.ts";
import type { NavBadge } from "../../../../shared/router/tool-definition.ts";
import { loadWorklogReminder, saveReminderTimes, worklogReminderQueryKey, type SaveTimesOutcome, type WorklogReminder } from "./api.ts";
import { REMINDER_POLL_MS, shortDaysBadge } from "./reminder-logic.ts";

/**
 * Dữ liệu nhắc (`GET /reminder`, 092 D-8): **một** query cho badge, banner, tiêu đề tab, thông báo và khối giờ nhắc. Khác query của trang ngày
 * và lịch (tắt + `refetch`, vì mỗi lần là một lần đọc Jira), query này **bật**: endpoint chỉ đọc bộ nhớ server, nên tải lại khi mount, focus,
 * nối lại luồng đẩy và theo chủ đề `worklog-assistant.reminder` đều rẻ. Lỗi tải giữ dữ liệu cũ (badge không nhấp nháy).
 *
 * `poll`: chỉ banner của shell (một chỗ mount mỗi tab) hỏi lại mỗi 60 giây, **kể cả khi tab ẩn**, để mốc nhắc và thông báo kịp giờ khi luồng
 * đẩy mất; nơi khác chỉ đăng ký cùng query (không thêm request).
 */
export function useWorklogReminder(options: { readonly poll?: boolean } = {}) {
  return useQuery<WorklogReminder>({
    queryKey: worklogReminderQueryKey,
    queryFn: async ({ signal }) => {
      const r = await loadWithTimeout(loadWorklogReminder, signal);
      if (r.kind !== "ok" || r.data === null) throw new Error("reminder load failed");
      return r.data;
    },
    retry: false,
    ...(options.poll ? { refetchInterval: REMINDER_POLL_MS, refetchIntervalInBackground: true } : {}),
  });
}

/** Hook huy hiệu của mục "Worklog theo ngày" (`ToolNavItem.useBadge`). */
export function useShortDaysBadge(): NavBadge | null {
  return shortDaysBadge(useWorklogReminder().data);
}

/**
 * Lưu cả danh sách giờ nhắc (`PUT /reminder/times`). Thành công: ghi `times` server trả vào query nhắc **trước khi** hết trạng thái đang lưu
 * (lần Thêm/Xoá kế tiếp dựng danh sách từ đó, không đợi lần tải lại), rồi tải lại query (mốc nhắc `due` đổi theo giờ). Route `self` cũng phát
 * chủ đề `worklog-assistant.reminder` tới các tab khác của chính người dùng.
 */
export function useSaveReminderTimes(onDone: (outcome: SaveTimesOutcome) => void) {
  const client = useQueryClient();
  return useMutation<SaveTimesOutcome, Error, readonly string[]>({
    mutationFn: (times) => saveReminderTimes(times),
    onSuccess: (outcome) => {
      if (outcome.ok) {
        client.setQueryData<WorklogReminder>(worklogReminderQueryKey, (old) => (old === undefined ? old : { ...old, times: outcome.times }));
        void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
      }
      onDone(outcome);
    },
    onError: () => onDone({ ok: false, error: "app_error" }),
  });
}
