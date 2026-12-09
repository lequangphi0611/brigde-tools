import type { Context } from "hono";
import type { CurrentUser } from "../../contexts/identity-access/application/current-user.ts";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";

const KEY = "currentUser";

/** Cổng phiên gắn người dùng hiện tại vào context của request (029, D-5). */
export function setCurrentUser(c: Context, user: CurrentUser): void {
  c.set(KEY, user);
}

/** Người dùng hiện tại; `undefined` khi route công khai hoặc chưa qua cổng. */
export function currentUserOf(c: Context): CurrentUser | undefined {
  return c.get(KEY) as CurrentUser | undefined;
}

const ACCESS_KEY = "userAccess";

/** Cổng phân quyền gắn quyền của người dùng hiện tại vào context (030, D-3). */
export function setUserAccess(c: Context, access: UserAccess): void {
  c.set(ACCESS_KEY, access);
}

/** Quyền của người dùng hiện tại; `undefined` khi route công khai, ngoại lệ probe, hoặc chưa qua cổng. */
export function userAccessOf(c: Context): UserAccess | undefined {
  return c.get(ACCESS_KEY) as UserAccess | undefined;
}
