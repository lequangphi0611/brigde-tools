import { isInvitePath } from "../identity/session-guard.ts";

/** Trang có sidebar? `/setup`, `/login`, `/change-password` (060) và `/invite/*` (059) vẽ không có sidebar. */
export function hasSidebar(pathname: string): boolean {
  return !(pathname === "/setup" || pathname === "/login" || pathname === "/change-password" || isInvitePath(pathname));
}
