import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { readSession, sessionGuardTarget } from "./session-guard.ts";
import { defaultLanding } from "./tool-access.ts";

interface GuardLocation {
  readonly pathname: string;
  readonly href: string;
  readonly search: unknown;
}

/** `beforeLoad` của route gốc, chạy trước guard onboarding của translator (D-13). */
export async function sessionGuard(client: QueryClient, location: GuardLocation): Promise<void> {
  const search = location.search as { redirect?: unknown } | undefined;
  const loginRedirect = typeof search?.redirect === "string" ? search.redirect : undefined;
  const target = sessionGuardTarget(location.pathname, location.href, loginRedirect, await readSession(client));
  if (target === null) return;
  if (target.to === "/login") throw redirect({ to: "/login", search: { redirect: target.redirect }, replace: true });
  if (target.to === "/change-password") throw redirect({ to: "/change-password", search: { redirect: target.redirect }, replace: true });
  if (target.to === "/setup") throw redirect({ to: "/setup", replace: true });
  throw redirect({ href: target.href ?? "/", replace: true });
}

/**
 * Trang mặc định của `/` (088 D-6): chạy sau guard phiên, trước `requireTool("translator")` của Inbox. Người không thấy translator
 * nhưng thấy tool khác được chuyển (thay URL) tới trang đầu của tool đó; còn lại ở `/` (030: không tool nào vẫn "Chưa có tool nào").
 */
export async function landingGuard(client: QueryClient, pathname: string, tools: readonly ToolDefinition[]): Promise<void> {
  if (pathname !== "/") return;
  const to = defaultLanding(tools, await readSession(client));
  if (to !== null) throw redirect({ to, replace: true });
}
