import { createRouter } from "@tanstack/react-router";
import { rootRoute } from "../shared/router/root-route.ts";
import { translatorRoutes } from "../tools/translator/routes.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { queryClient } from "./query-client.ts";
import { AppShell } from "./shell/AppShell.tsx";

rootRoute.update({ component: AppShell, notFoundComponent: NotFoundPage });

export const routeTree = rootRoute.addChildren([...translatorRoutes]);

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
