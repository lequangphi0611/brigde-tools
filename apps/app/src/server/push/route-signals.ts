import type { ApiAfterWrite } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";
import type { PushHub } from "./push-hub.ts";

/** Chủ đề quản trị phát sau route ghi của tool `app`/`admin` (D-3). */
const ADMIN_TOPICS = ["admin.members", "admin.invites", "admin.aiSettings"] as const;

/**
 * Nguồn tín hiệu "route ghi thành công" (052, D-3), gắn vào `createApiRouter` (`afterWrite`):
 * - route `write` (và `scoped`, 116) 2xx của tool T → mọi chủ đề đã đăng ký của T (trạm lọc theo người nhận);
 * - route `self` 2xx của tool T → mọi chủ đề của T, chỉ tới kết nối của chính người gọi;
 * - route ghi 2xx của tool `app` hoặc `admin` → `admin.members`, `admin.invites`, `admin.aiSettings` (068) và kiểm lại mọi kết nối (D-6).
 * `GET` và response 4xx/5xx không tới đây (kiểm trong `createApiRouter`).
 */
export function createRouteSignals(hub: Pick<PushHub, "signal" | "topicsOf" | "revalidate">): ApiAfterWrite {
  return (c, route) => {
    if (route.tool === "app" || route.tool === "admin") {
      hub.signal(ADMIN_TOPICS);
      hub.revalidate();
      return;
    }
    const topics = hub.topicsOf(route.tool);
    if (route.access === "self") {
      const user = currentUserOf(c);
      if (user) hub.signal(topics, { userId: user.userId });
      return;
    }
    hub.signal(topics);
  };
}
