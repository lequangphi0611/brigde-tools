import type { ApiAfterWrite } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";
import type { PushHub } from "./push-hub.ts";

/** Chủ đề quản trị phát sau route ghi của tool `app`/`admin` (D-3). */
const ADMIN_TOPICS = ["admin.members", "admin.invites", "admin.aiSettings"] as const;

/**
 * Chủ đề phát thêm sau route ghi 2xx của một tool, theo `<METHOD> <đường khai báo>`. 120a: gỡ board thu hồi quyền board và bỏ board
 * khỏi quyền mẫu link mời (Identity), nên màn Thành viên/Link mời của admin cũng phải làm mới.
 */
const EXTRA_TOPICS: Readonly<Record<string, readonly string[]>> = {
  "DELETE /api/projects/:seq": ["admin.members", "admin.invites"],
  "POST /api/projects/self-grant": ["admin.members"],
};

/**
 * Nguồn tín hiệu "route ghi thành công" (052, D-3), gắn vào `createApiRouter` (`afterWrite`):
 * - route `write` (và `scoped`, 116) 2xx của tool T → mọi chủ đề đã đăng ký của T (trạm lọc theo người nhận);
 * - route `self` 2xx của tool T → mọi chủ đề của T, chỉ tới kết nối của chính người gọi;
 * - route ghi 2xx của tool `app` hoặc `admin` → `admin.members`, `admin.invites`, `admin.aiSettings` (068) và kiểm lại mọi kết nối (D-6);
 * - route có trong `EXTRA_TOPICS` (120a `DELETE /api/projects/:seq`; 119 `POST /api/projects/self-grant`: quyền member đổi) phát thêm các chủ đề đó cùng lần tín hiệu của tool.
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
    hub.signal([...topics, ...(EXTRA_TOPICS[`${route.method} ${route.path}`] ?? [])]);
  };
}
