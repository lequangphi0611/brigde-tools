import { createRoute } from "@tanstack/react-router";
import { lazyPages } from "../../shared/router/lazy-pages.ts";
import { rootRoute, type RouterContext } from "../../shared/router/root-route.ts";
import { requireTool } from "../../shared/router/tool-guard.ts";

const page = lazyPages(() => import("./pages.ts"));

/** Route nhóm Vận hành (224). Khi kiểm quyền vẫn là tool `admin`; tách khỏi `app/admin` để có file tải sau riêng (ADR-0074). */
const requireAdmin = ({ context }: { readonly context: RouterContext }) => requireTool("admin", context);

export const adminAttentionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/attention",
  beforeLoad: requireAdmin,
  component: page("AttentionPage"),
});

export const adminUsageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/usage",
  beforeLoad: requireAdmin,
  component: page("UsagePage"),
});

export const adminErrorsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/errors",
  beforeLoad: requireAdmin,
  component: page("ErrorsPage"),
});

export const adminPersonErrorsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/errors/$userId",
  beforeLoad: requireAdmin,
  component: page("PersonErrorsPage"),
});

export const adminSpeedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/speed",
  beforeLoad: requireAdmin,
  component: page("SpeedPage"),
});

export const adminDataRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/data",
  beforeLoad: requireAdmin,
  component: page("DataPage"),
});

export const adminMessagesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin/messages",
  beforeLoad: requireAdmin,
  component: page("AdminMessagesPage"),
});

export const operationsRoutes = [adminAttentionRoute, adminUsageRoute, adminErrorsRoute, adminPersonErrorsRoute, adminSpeedRoute, adminDataRoute, adminMessagesRoute];
