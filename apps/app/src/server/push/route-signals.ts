import type { ApiAfterWrite } from "../api-route.ts";
import { currentUserOf } from "../identity/current-user.ts";
import { MESSAGE_ACK_PATH, MESSAGES_SEEN_PATH, RECALL_MESSAGE_PATH, SEND_MESSAGE_PATH } from "../messaging/messages-api.ts";
import { CLIENT_ERROR_PATH } from "../monitoring/error-api.ts";
import { USAGE_PATH } from "../monitoring/usage-api.ts";
import { WHATS_NEW_SEEN_PATH } from "../whats-new/whats-new-api.ts";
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
 * Route ghi không phát tín hiệu nào (125, D-9), theo `<METHOD> <đường khai báo>`: đánh dấu "Có gì mới" đã xem chỉ là dữ liệu của chính
 * người gọi; phát chủ đề quản trị + kiểm lại kết nối sẽ cho tab admin biết "ai vừa xem" qua thời điểm tải lại. Báo mở màn hình (220) và
 * báo trang hỏng (221) cũng vậy. Bốn route ghi của tin nhắn (223, 233, ADR-0087) cũng im lặng ở đây: chỉ use case biết ai nhận tin và có gì đổi
 * không, nên use case tự phát chủ đề có đích sau transaction.
 */
const SILENT_ROUTES: ReadonlySet<string> = new Set([
  `PUT ${WHATS_NEW_SEEN_PATH}`,
  `POST ${USAGE_PATH}`,
  `POST ${CLIENT_ERROR_PATH}`,
  `PUT ${MESSAGES_SEEN_PATH}`,
  `POST ${MESSAGE_ACK_PATH}`,
  `POST ${SEND_MESSAGE_PATH}`,
  `POST ${RECALL_MESSAGE_PATH}`,
]);

/**
 * Nguồn tín hiệu "route ghi thành công" (052, D-3), gắn vào `createApiRouter` (`afterWrite`):
 * - route `write` (và `scoped`, 116) 2xx của tool T → mọi chủ đề đã đăng ký của T (trạm lọc theo người nhận);
 * - route `self` 2xx của tool T → mọi chủ đề của T, chỉ tới kết nối của chính người gọi;
 * - route ghi 2xx của tool `app` hoặc `admin` → `admin.members`, `admin.invites`, `admin.aiSettings` (068) và kiểm lại mọi kết nối (D-6);
 * - route có trong `EXTRA_TOPICS` (120a `DELETE /api/projects/:seq`; 119 `POST /api/projects/self-grant`: quyền member đổi) phát thêm các chủ đề đó cùng lần tín hiệu của tool;
 * - route có trong `SILENT_ROUTES` (125 `PUT /api/whats-new/seen`, 220 `POST /api/usage`, 221 `POST /api/client-errors`, 223 và 233 bốn route ghi của tin nhắn) không phát gì, không kiểm lại kết nối.
 * `GET` và response 4xx/5xx không tới đây (kiểm trong `createApiRouter`).
 */
export function createRouteSignals(hub: Pick<PushHub, "signal" | "topicsOf" | "revalidate">): ApiAfterWrite {
  return (c, route) => {
    if (SILENT_ROUTES.has(`${route.method} ${route.path}`)) return;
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
