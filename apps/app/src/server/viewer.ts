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

/**
 * (116, D-2; ADR-0054) Người yêu cầu job dịch của request: người dùng hiện tại + luật key cố định lúc bấm (admin → `app`: job của app,
 * radio + key app; member → `requester`: luật key chung của người đó). Kiểu cấu trúc như `TranslationRequester` (server không ép tool
 * import Identity). Chưa qua cổng phiên → ném.
 */
export function currentRequester(c: Context): { userId: number; keyRule: "app" | "requester" } {
  const user = currentUserOf(c);
  if (!user) throw new Error("currentRequester: request chưa qua cổng phiên");
  return { userId: user.userId, keyRule: user.role === "admin" ? "app" : "requester" };
}
