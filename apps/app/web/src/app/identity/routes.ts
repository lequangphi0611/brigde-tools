import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "../../shared/router/root-route.ts";
import { AccountPage } from "./AccountPage.tsx";
import { LoginPage } from "./LoginPage.tsx";
import { SetupPage } from "./SetupPage.tsx";

/** Route nền tảng của danh tính (029): `/setup`, `/login` (không sidebar, xem `AppShell`), `/account`. Guard phiên ở `rootRoute` (`app/router.tsx`). */
export const setupRoute = createRoute({ getParentRoute: () => rootRoute, path: "/setup", component: SetupPage });
export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: z.object({ redirect: z.string().max(2000).optional().catch(undefined) }),
  component: LoginPage,
});
export const accountRoute = createRoute({ getParentRoute: () => rootRoute, path: "/account", component: AccountPage });

export const identityRoutes = [setupRoute, loginRoute, accountRoute];
