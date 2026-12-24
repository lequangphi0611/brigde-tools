import { createRoute } from "@tanstack/react-router";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";
import { SlackConnectionsPage } from "./features/slack-connections/index.ts";
import { SourceSettingsPage } from "./features/source-settings/index.ts";

/** Trang cấu hình chỉ admin (173f): `requireTool` trước (member chưa được cấp tool), rồi `requireAdminPage` (khi tool được mở cho member). */
const requireCatchupAdmin = async ({ context }: { readonly context: RouterContext }) => {
  await requireTool("slack-catchup", context);
  await requireAdminPage("slack-catchup", context);
};

export const catchupSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/slack-catchup/admin",
  beforeLoad: requireCatchupAdmin,
  component: SourceSettingsPage,
});

/** Kết nối của chính người dùng (174f): chỉ cần quyền dùng tool, không đòi admin. */
export const catchupConnectionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/slack-catchup/connections",
  beforeLoad: async ({ context }) => {
    await requireTool("slack-catchup", context);
  },
  component: SlackConnectionsPage,
});

export const slackCatchupRoutes = [catchupConnectionsRoute, catchupSettingsRoute];
