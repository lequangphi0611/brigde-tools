import { createRoute, redirect } from "@tanstack/react-router";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireTool } from "../../shared/router/tool-guard.ts";
import { AiSettingsPage } from "./ai-settings/AiSettingsPage.tsx";
import { InvitesPage } from "./invites/InvitesPage.tsx";
import { MembersPage } from "./members/MembersPage.tsx";
import { AdminProjectsPage } from "./projects/AdminProjectsPage.tsx";

/** Route khu Quản trị (058). Mọi route gọi `requireTool("admin")` đầu `beforeLoad`: member thấy trang chưa được cấp quyền, URL giữ nguyên. */
const requireAdmin = ({ context }: { readonly context: RouterContext }) => requireTool("admin", context);

export const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  beforeLoad: async ({ context }) => {
    await requireAdmin({ context });
    throw redirect({ to: "/admin/invites", replace: true });
  },
});
export const adminInvitesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/invites",
  beforeLoad: requireAdmin,
  component: InvitesPage,
});

export const adminMembersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/members",
  beforeLoad: requireAdmin,
  component: MembersPage,
});

export const adminAiSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/ai-settings",
  beforeLoad: requireAdmin,
  component: AiSettingsPage,
});

export const adminProjectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/projects",
  beforeLoad: requireAdmin,
  component: AdminProjectsPage,
});

export const adminRoutes = [adminRoute, adminInvitesRoute, adminMembersRoute, adminAiSettingsRoute, adminProjectsRoute];
