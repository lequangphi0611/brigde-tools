import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { readSession, sessionGuardTarget } from "./session-guard.ts";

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
