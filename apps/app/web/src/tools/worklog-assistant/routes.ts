import { createRoute } from "@tanstack/react-router";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireAdminPage, requireTool } from "../../shared/router/tool-guard.ts";
import { WorklogHomePage } from "./features/home/index.ts";
import { JiraSettingsPage } from "./features/jira-settings/index.ts";

/** Mọi route của tool gọi `requireTool` đầu `beforeLoad` (030): chưa được cấp quyền thì trang "chưa được cấp quyền", URL giữ nguyên. */
const requireWorklog = ({ context }: { readonly context: RouterContext }) => requireTool("worklog-assistant", context);

/** Trang chỉ admin (061): sau `requireWorklog`, member được dùng tool vẫn thấy trang chưa được cấp quyền biến thể `admin`. */
const requireWorklogAdmin = async ({ context }: { readonly context: RouterContext }) => {
  await requireWorklog({ context });
  await requireAdminPage("worklog-assistant", context);
};

export const worklogHomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant",
  beforeLoad: requireWorklog,
  component: WorklogHomePage,
});

export const worklogJiraSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/worklog-assistant/admin",
  beforeLoad: requireWorklogAdmin,
  component: JiraSettingsPage,
});

export const worklogAssistantRoutes = [worklogHomeRoute, worklogJiraSettingsRoute];
