import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconCalendar, IconClock, IconPlug, IconRules, IconSliders } from "../../shared/ui/Icons.tsx";
import { WorklogBanner } from "./features/auto-log/index.ts";
import { useShortDaysBadge } from "./features/reminder/index.ts";

/**
 * Tool Worklog Assistant trong shell (088, ADR-0017): tool cấp không theo project (`scope: "none"` ở danh mục backend).
 * "Worklog theo ngày" (090) đứng đầu nhóm vì là trang dùng hằng ngày; trang mặc định của `/` vẫn là Kết nối Jira (`landing`, 088 D-6).
 * Lịch worklog (091) không có mục riêng: vào từ link "Xem lịch" của trang ngày, và mục "Worklog theo ngày" sáng khi ở lịch.
 * Bộ rule log work (093) không có mục riêng: vào từ link trên trang Kết nối Jira, và mục "Kết nối Jira" sáng khi ở trang rule.
 * Soạn log bằng chat (095) không có mục riêng: vào từ link "Soạn bằng chat" của trang ngày, mục "Worklog theo ngày" sáng ở trang chat.
 * Nhắc log work (092): badge số ngày thiếu trên mục "Worklog theo ngày" (không thêm mục nav), `banner` của shell (banner + tiêu đề tab + thông báo;
 * 206: kết quả tự log thế chỗ banner nhắc khi có).
 */
export const worklogAssistantTool: ToolDefinition = {
  id: "worklog-assistant",
  name: "Worklog Assistant",
  icon: IconClock,
  landing: "/worklog-assistant/day",
  banner: WorklogBanner,
  nav: [
    { label: "Worklog theo ngày", icon: IconClock, to: "/worklog-assistant/day", testId: "nav-worklog-day", activeOn: ["/worklog-assistant/day", "/worklog-assistant/chat"], useBadge: useShortDaysBadge },
    { label: "Lịch worklog", icon: IconCalendar, to: "/worklog-assistant/calendar", testId: "nav-worklog-calendar", activeOn: ["/worklog-assistant/calendar"] },
    { label: "Kết nối Jira", icon: IconPlug, to: "/worklog-assistant", testId: "nav-worklog-home", activeOn: ["/worklog-assistant"], section: "setup" },
    { label: "Bộ rule log work", icon: IconRules, to: "/worklog-assistant/rules", testId: "nav-worklog-rules", activeOn: ["/worklog-assistant/rules", "/worklog-assistant/shared-rules"], section: "setup" },
    { label: "Cài đặt Jira", icon: IconSliders, to: "/worklog-assistant/admin", testId: "nav-worklog-jira-settings", activeOn: ["/worklog-assistant/admin"], adminOnly: true, section: "admin" },
  ],
};
