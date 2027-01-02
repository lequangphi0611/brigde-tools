import { createRouter, ErrorComponent, type ErrorComponentProps } from "@tanstack/react-router";
import { rootRoute, setRootGuard } from "../shared/router/root-route.ts";
import { PageLoadError } from "../shared/router/lazy-pages.ts";
import { AdminOnlyDenied, setAdminGuard, setToolGuard, ToolAccessDenied } from "../shared/router/tool-guard.ts";
import { reportCaughtError } from "./client-errors/install-client-errors.ts";
import { readSession } from "./identity/session-guard.ts";
import { adminRouteTarget, toolAccessTarget } from "./identity/tool-access.ts";
import { landingGuard, sessionGuard } from "./identity/root-guard.ts";
import { adminRoutes } from "./admin/routes.ts";
import { identityRoutes } from "./identity/routes.ts";
import { operationsRoutes } from "./operations/routes.ts";
import { translatorRoutes } from "../tools/translator/routes.ts";
import { worklogAssistantRoutes } from "../tools/worklog-assistant/routes.ts";
import { todoRoutes } from "../tools/todo/routes.ts";
import { slackCatchupRoutes } from "../tools/slack-catchup/routes.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { NoAccessPage } from "./NoAccessPage.tsx";
import { PageLoadFailedPage } from "./PageLoadFailedPage.tsx";
import { queryClient } from "./query-client.ts";
import { AppShell } from "./shell/AppShell.tsx";
import { tools } from "./tool-registry.ts";

rootRoute.update({ component: AppShell, notFoundComponent: NotFoundPage });
// Guard phiên (029) chạy trước mọi guard của tool (vd. onboarding 022); lỗi mạng thì cho qua (API vẫn chặn).
// Sau đó trang mặc định của `/` (088 D-6): người không thấy translator được chuyển tới tool hiển thị đầu tiên.
setRootGuard(async ({ context, location }) => {
  await sessionGuard(context.queryClient, location);
  await landingGuard(context.queryClient, location.pathname, tools);
});

// Guard theo tool (030): route của tool mà người dùng không thấy → trang "chưa được cấp quyền" (lỗi riêng + errorComponent: URL giữ nguyên).
setToolGuard(async (toolId, context) => {
  if (toolAccessTarget(toolId, tools, await readSession(context.queryClient)) === "no_access") throw new ToolAccessDenied(toolId);
});

// Guard trang chỉ admin (061): chạy sau guard theo tool.
setAdminGuard(async (context) => adminRouteTarget(await readSession(context.queryClient)) === "admin_only");

function RouteError(props: ErrorComponentProps) {
  if (props.error instanceof ToolAccessDenied) return <NoAccessPage toolId={props.error.toolId} />;
  if (props.error instanceof AdminOnlyDenied) return <NoAccessPage toolId={props.error.toolId} adminOnly />;
  if (props.error instanceof PageLoadError) return <PageLoadFailedPage />;
  return <ErrorComponent {...props} />;
}

export const routeTree = rootRoute.addChildren([...identityRoutes, ...adminRoutes, ...operationsRoutes, ...translatorRoutes, ...worklogAssistantRoutes, ...todoRoutes, ...slackCatchupRoutes]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultNotFoundComponent: NotFoundPage,
  defaultErrorComponent: RouteError,
  // Lỗi boundary bắt được thì tự báo (221).
  defaultOnCatch: reportCaughtError,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
