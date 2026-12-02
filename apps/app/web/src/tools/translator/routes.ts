import { createRoute, redirect } from "@tanstack/react-router";
import { rootRoute } from "../../shared/router/root-route.ts";
import { InboxPage } from "./features/inbox/index.ts";
import { IssueRoute } from "./features/issue-reader/index.ts";
import { guardTarget, OnboardingPage, readOnboarding } from "./features/onboarding/index.ts";
import { QueuePage } from "./features/queue/index.ts";
import { StatusPage } from "./features/status/index.ts";

/**
 * Route của tool Issue Translator. Giữ nguyên URL `/` và `/issues/<encodeURIComponent(id)>`: toast (ADR-0005) và e2e đã khoá
 * phụ thuộc vào chúng. Tool sau dùng tiền tố `/<tool-id>/…`.
 */
export const inboxRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  // Chưa có project → /onboarding (022). Lỗi đọc trạng thái thì ở lại Inbox (fail open).
  beforeLoad: async ({ context }) => {
    if (guardTarget("/", await readOnboarding(context.queryClient)) === "/onboarding") throw redirect({ to: "/onboarding" });
  },
  component: InboxPage,
});
export const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  // Đã có project → về Inbox (guard hai chiều, luôn hỏi lại server).
  beforeLoad: async ({ context }) => {
    if (guardTarget("/onboarding", await readOnboarding(context.queryClient)) === "/") throw redirect({ to: "/" });
  },
  component: OnboardingPage,
});
export const issueRoute = createRoute({ getParentRoute: () => rootRoute, path: "/issues/$id", component: IssueRoute });
export const statusRoute = createRoute({ getParentRoute: () => rootRoute, path: "/status", component: StatusPage });

export const queueRoute = createRoute({ getParentRoute: () => rootRoute, path: "/queue", component: QueuePage });

export const translatorRoutes = [inboxRoute, onboardingRoute, issueRoute, queueRoute, statusRoute] as const;
