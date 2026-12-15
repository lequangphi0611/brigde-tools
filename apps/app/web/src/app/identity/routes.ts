import { createRoute } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "../../shared/router/root-route.ts";
import { AccountAiKeyPage } from "./AccountAiKeyPage.tsx";
import { AccountPage } from "./AccountPage.tsx";
import { ChangePasswordPage } from "./ChangePasswordPage.tsx";
import { InvitePage } from "./InvitePage.tsx";
import { LoginPage } from "./LoginPage.tsx";
import { SetupPage } from "./SetupPage.tsx";

/** Route nền tảng của danh tính (029): `/setup`, `/login`, `/change-password` (060) (không sidebar, xem `AppShell`), `/account` và `/account/ai-key` (073). Guard phiên ở `rootRoute` (`app/router.tsx`). */
export const setupRoute = createRoute({ getParentRoute: () => rootRoute, path: "/setup", component: SetupPage });
export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: z.object({ redirect: z.string().max(2000).optional().catch(undefined) }),
  component: LoginPage,
});
export const changePasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/change-password",
  validateSearch: z.object({ redirect: z.string().max(2000).optional().catch(undefined) }),
  component: ChangePasswordPage,
});
export const accountRoute = createRoute({ getParentRoute: () => rootRoute, path: "/account", component: AccountPage });
/** `/account/ai-key` (073): trang "Key AI của bạn" của khu Tài khoản, cùng cấp `/account` (thanh con `AccountNav` nối hai trang). */
export const accountAiKeyRoute = createRoute({ getParentRoute: () => rootRoute, path: "/account/ai-key", component: AccountAiKeyPage });

/** `/invite/<token>` (059): công khai, không sidebar, miễn guard phiên (xem `session-guard.ts`). */
export const invitePage = createRoute({ getParentRoute: () => rootRoute, path: "/invite/$token", component: InvitePage });

export const identityRoutes = [setupRoute, loginRoute, changePasswordRoute, accountRoute, accountAiKeyRoute, invitePage];
