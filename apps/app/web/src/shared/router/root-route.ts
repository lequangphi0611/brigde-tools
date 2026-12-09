import { createRootRouteWithContext, notFound } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";

export interface RouterContext {
  readonly queryClient: QueryClient;
}

/**
 * Route gốc dùng chung (ADR-0017): tool khai báo route con với `getParentRoute: () => rootRoute`, nhờ vậy tool không phải
 * import `app/`. Layout (AppShell) và trang không tìm thấy được gắn ở `app/router.tsx`.
 */
export interface RootGuardArgs {
  readonly context: RouterContext;
  readonly location: { readonly pathname: string; readonly href: string; readonly search: unknown };
}

let rootGuard: ((args: RootGuardArgs) => Promise<void>) | null = null;

/** `app/` đăng ký guard chạy đầu tiên cho mọi điều hướng (guard phiên 029); `shared/` không import `app/`. */
export function setRootGuard(guard: (args: RootGuardArgs) => Promise<void>): void {
  rootGuard = guard;
}

export const rootRoute = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async ({ context, location }) => {
    await rootGuard?.({ context, location });
    // Đường có `/` cuối (trừ `/`) là đường lạ: không coi `/issues/x/` là `/issues/x` (giữ hành vi của router cũ).
    if (location.pathname !== "/" && location.pathname.endsWith("/")) throw notFound();
  },
});
