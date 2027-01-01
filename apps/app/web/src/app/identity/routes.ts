import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { lazyPages } from "../../shared/router/lazy-pages.ts";
import { rootRoute } from "../../shared/router/root-route.ts";

const page = lazyPages(() => import("./pages.ts"));

/** Route nền tảng của danh tính (029): `/setup`, `/login`, `/change-password` (060) (không sidebar, xem `AppShell`), `/account` và `/account/ai-key` (073). Guard phiên ở `rootRoute` (`app/router.tsx`). */
export const setupRoute = createRoute({ getParentRoute: () => rootRoute, path: "/setup", component: page("SetupPage") });
export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: z.object({ redirect: z.string().max(2000).optional().catch(undefined) }),
  component: page("LoginPage"),
});
export const changePasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/change-password",
  validateSearch: z.object({ redirect: z.string().max(2000).optional().catch(undefined) }),
  component: page("ChangePasswordPage"),
});
export const accountRoute = createRoute({ getParentRoute: () => rootRoute, path: "/account", component: page("AccountPage") });
/** `/account/ai-key` (073): trang "Key AI của bạn" của khu Tài khoản, cùng cấp `/account` (thanh con `AccountNav` nối hai trang). */
export const accountAiKeyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/account/ai-key", component: page("AccountAiKeyPage") });

/** `/messages` (223): tin mình nhận. Trang nền tảng, không `requireTool`; component ở `app/messages/`. */
export const messagesRoute = createRoute({ getParentRoute: () => rootRoute, path: "/messages", component: page("MessagesPage") });

/** `/invite/<token>` (059): công khai, không sidebar, miễn guard phiên (xem `session-guard.ts`). */
export const invitePage = createRoute({ getParentRoute: () => rootRoute, path: "/invite/$token", component: page("InvitePage") });

export const identityRoutes = [setupRoute, loginRoute, changePasswordRoute, accountRoute, accountAiKeyRoute, messagesRoute, invitePage];
