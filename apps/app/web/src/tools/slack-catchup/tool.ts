import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconChat, IconSliders } from "../../shared/ui/Icons.tsx";

/**
 * Tool Slack Catchup trong shell (173f). Backend để tool ở `ADMIN_ONLY_TOOLS`: `system` làm member không thấy. Mục "Cài đặt Slack" và
 * route của nó vẫn `adminOnly` để khi mở tool cho member (M4) và bỏ `system`, trang cấu hình không lộ. Màn sau đứng trước mục này.
 */
export const slackCatchupTool: ToolDefinition = {
  id: "slack-catchup",
  name: "Slack Catchup",
  icon: IconChat,
  system: true,
  nav: [
    { label: "Cài đặt Slack", icon: IconSliders, to: "/slack-catchup/admin", testId: "nav-catchup-settings", activeOn: ["/slack-catchup/admin"], adminOnly: true },
  ],
};
