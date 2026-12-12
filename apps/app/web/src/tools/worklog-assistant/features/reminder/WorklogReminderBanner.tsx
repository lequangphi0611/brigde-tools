import { shortDayCountOf } from "./reminder-logic.ts";
import { useTabTitle } from "./use-tab-title.ts";
import { useWorklogReminder } from "./use-worklog-reminder.ts";

/**
 * `ToolDefinition.banner` của Worklog Assistant (092 D-10): shell mount một lần ở mọi trang có sidebar khi người xem thấy tool. Chỗ duy nhất
 * poll query nhắc; chạy hiệu ứng tiêu đề tab. Không có gì để hiện → `null` (không thêm DOM).
 */
export function WorklogReminderBanner() {
  const reminder = useWorklogReminder({ poll: true });
  useTabTitle(shortDayCountOf(reminder.data?.shortDays));
  return null;
}
