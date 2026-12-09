import { createRouter, ErrorComponent, type ErrorComponentProps } from "@tanstack/react-router";
import { rootRoute, setRootGuard } from "../shared/router/root-route.ts";
import { setToolGuard, ToolAccessDenied } from "../shared/router/tool-guard.ts";
import { readSession } from "./identity/session-guard.ts";
import { toolAccessTarget } from "./identity/tool-access.ts";
import { sessionGuard } from "./identity/root-guard.ts";
import { adminRoutes } from "./admin/routes.ts";
import { identityRoutes } from "./identity/routes.ts";
import { translatorRoutes } from "../tools/translator/routes.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { NoAccessPage } from "./NoAccessPage.tsx";
import { queryClient } from "./query-client.ts";
import { AppShell } from "./shell/AppShell.tsx";
import { tools } from "./tool-registry.ts";

rootRoute.update({ component: AppShell, notFoundComponent: NotFoundPage });
// Guard phiên (029) chạy trước mọi guard của tool (vd. onboarding 022); lỗi mạng thì cho qua (API vẫn chặn).
setRootGuard(({ context, location }) => sessionGuard(context.queryClient, location));

// Guard theo tool (030): route của tool mà người dùng không thấy → trang "chưa được cấp quyền" (lỗi riêng + errorComponent: URL giữ nguyên).
setToolGuard(async (toolId, context) => {
  if (toolAccessTarget(toolId, tools, await readSession(context.queryClient)) === "no_access") throw new ToolAccessDenied(toolId);
});

function RouteError(props: ErrorComponentProps) {
  return props.error instanceof ToolAccessDenied ? <NoAccessPage toolId={props.error.toolId} /> : <ErrorComponent {...props} />;
}

export const routeTree = rootRoute.addChildren([...identityRoutes, ...adminRoutes, ...translatorRoutes]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultNotFoundComponent: NotFoundPage,
  defaultErrorComponent: RouteError,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
