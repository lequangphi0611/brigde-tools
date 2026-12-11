import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconClock, IconPlug, IconSliders } from "../../shared/ui/Icons.tsx";

/** Tool Worklog Assistant trong shell (088, ADR-0017): tool cấp không theo project (`scope: "none"` ở danh mục backend). */
export const worklogAssistantTool: ToolDefinition = {
  id: "worklog-assistant",
  name: "Worklog Assistant",
  icon: IconClock,
  nav: [
    { label: "Kết nối Jira", icon: IconPlug, to: "/worklog-assistant", testId: "nav-worklog-home", activeOn: ["/worklog-assistant"] },
    { label: "Cài đặt Jira", icon: IconSliders, to: "/worklog-assistant/admin", testId: "nav-worklog-jira-settings", activeOn: ["/worklog-assistant/admin"], adminOnly: true },
  ],
};
