import { createRootRouteWithContext, notFound } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";

export interface RouterContext {
  readonly queryClient: QueryClient;
}

/**
 * Route gốc dùng chung (ADR-0017): tool khai báo route con với `getParentRoute: () => rootRoute`, nhờ vậy tool không phải
 * import `app/`. Layout (AppShell) và trang không tìm thấy được gắn ở `app/router.tsx`.
 */
export const rootRoute = createRootRouteWithContext<RouterContext>()({
  // Đường có `/` cuối (trừ `/`) là đường lạ: không coi `/issues/x/` là `/issues/x` (giữ hành vi của router cũ).
  beforeLoad: ({ location }) => {
    if (location.pathname !== "/" && location.pathname.endsWith("/")) throw notFound();
  },
});
