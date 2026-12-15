import type { Context } from "hono";
import { viewerIdOf } from "../contexts/identity-access/domain/session.ts";
import type { ViewerId } from "../shared/viewer.ts";
import { currentUserOf } from "./identity/current-user.ts";

/**
 * Người xem của request (048, 029 D-9) = người dùng đăng nhập do cổng phiên gắn (`user:<id>`).
 * Không có người dùng (lỗi lắp ráp: route chưa qua cổng) thì ném (500), không bao giờ rơi về `local`.
 */
export function currentViewer(c: Context): ViewerId {
  const user = currentUserOf(c);
  if (!user) throw new Error("currentViewer: request chưa qua cổng phiên");
  return viewerIdOf(user.userId);
}

/** userId của người dùng hiện tại (088: cho route của tool cần ghi `by=<userId>` mà không import Identity). Chưa qua cổng phiên → ném. */
export function currentUserId(c: Context): number {
  const user = currentUserOf(c);
  if (!user) throw new Error("currentUserId: request chưa qua cổng phiên");
  return user.userId;
}
