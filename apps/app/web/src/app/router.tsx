import { createRouter } from "@tanstack/react-router";
import { rootRoute, setRootGuard } from "../shared/router/root-route.ts";
import { sessionGuard } from "./identity/root-guard.ts";
import { identityRoutes } from "./identity/routes.ts";
import { translatorRoutes } from "../tools/translator/routes.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { queryClient } from "./query-client.ts";
import { AppShell } from "./shell/AppShell.tsx";

rootRoute.update({ component: AppShell, notFoundComponent: NotFoundPage });
// Guard phiên (029) chạy trước mọi guard của tool (vd. onboarding 022); lỗi mạng thì cho qua (API vẫn chặn).
setRootGuard(({ context, location }) => sessionGuard(context.queryClient, location));

export const routeTree = rootRoute.addChildren([...identityRoutes, ...translatorRoutes]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultNotFoundComponent: NotFoundPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
