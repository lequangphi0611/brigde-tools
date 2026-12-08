import type { Context } from "hono";
import type { CurrentUser } from "../../contexts/identity-access/application/current-user.ts";

const KEY = "currentUser";

/** Cổng phiên gắn người dùng hiện tại vào context của request (029, D-5). */
export function setCurrentUser(c: Context, user: CurrentUser): void {
  c.set(KEY, user);
}

/** Người dùng hiện tại; `undefined` khi route công khai hoặc chưa qua cổng. */
export function currentUserOf(c: Context): CurrentUser | undefined {
  return c.get(KEY) as CurrentUser | undefined;
}
