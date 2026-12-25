import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconChat, IconInbox, IconList, IconPlug, IconSliders } from "../../shared/ui/Icons.tsx";

/**
 * Tool Slack Catchup trong shell (173f). Backend để tool ở `ADMIN_ONLY_TOOLS`: `system` làm member không thấy. Mục "Cài đặt Slack" và
 * route của nó vẫn `adminOnly` để khi mở tool cho member (M4) và bỏ `system`, trang cấu hình không lộ. Mục của người dùng (175f
 * "Chọn channel", 177f "Memo", 174f "Kết nối Slack") đứng trước mục này.
 */
export const slackCatchupTool: ToolDefinition = {
  id: "slack-catchup",
  name: "Slack Catchup",
  icon: IconChat,
  system: true,
  nav: [
    { label: "Chọn channel", icon: IconList, to: "/slack-catchup/channels", testId: "nav-catchup-channels", activeOn: ["/slack-catchup/channels"] },
    { label: "Memo", icon: IconInbox, to: "/slack-catchup", testId: "nav-catchup-memos", activeOn: ["/slack-catchup", "/slack-catchup/memos/$id"] },
    { label: "Kết nối Slack", icon: IconPlug, to: "/slack-catchup/connections", testId: "nav-catchup-connections", activeOn: ["/slack-catchup/connections"] },
    { label: "Cài đặt Slack", icon: IconSliders, to: "/slack-catchup/admin", testId: "nav-catchup-settings", activeOn: ["/slack-catchup/admin"], adminOnly: true },
  ],
};
