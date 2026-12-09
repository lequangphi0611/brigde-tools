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
