import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconCalendar, IconClock, IconPlug, IconSliders } from "../../shared/ui/Icons.tsx";

/**
 * Tool Worklog Assistant trong shell (088, ADR-0017): tool cấp không theo project (`scope: "none"` ở danh mục backend).
 * "Worklog theo ngày" (090) đứng đầu nhóm vì là trang dùng hằng ngày; trang mặc định của `/` vẫn là Kết nối Jira (`landing`, 088 D-6).
 * Lịch worklog (091) không có mục riêng: vào từ link "Xem lịch" của trang ngày, và mục "Worklog theo ngày" sáng khi ở lịch.
 */
export const worklogAssistantTool: ToolDefinition = {
  id: "worklog-assistant",
  name: "Worklog Assistant",
  icon: IconClock,
  landing: "/worklog-assistant",
  nav: [
    { label: "Worklog theo ngày", icon: IconCalendar, to: "/worklog-assistant/day", testId: "nav-worklog-day", activeOn: ["/worklog-assistant/day", "/worklog-assistant/calendar"] },
    { label: "Kết nối Jira", icon: IconPlug, to: "/worklog-assistant", testId: "nav-worklog-home", activeOn: ["/worklog-assistant"] },
    { label: "Cài đặt Jira", icon: IconSliders, to: "/worklog-assistant/admin", testId: "nav-worklog-jira-settings", activeOn: ["/worklog-assistant/admin"], adminOnly: true },
  ],
};
