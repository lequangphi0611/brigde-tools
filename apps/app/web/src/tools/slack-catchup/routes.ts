import { createRoute } from "@tanstack/react-router";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";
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

export const slackCatchupRoutes = [catchupSettingsRoute];
