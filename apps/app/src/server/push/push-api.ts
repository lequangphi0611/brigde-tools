import { streamSSE } from "hono/streaming";
import type { ApiRouter } from "../api-route.ts";
import { currentUserOf, userAccessOf } from "../identity/current-user.ts";
import type { PushHub } from "./push-hub.ts";
import { pushSubjectOf } from "./push-subject.ts";

export interface PushApiDeps {
  readonly hub: PushHub;
  /** Harness (052): `true` thì từ chối mở luồng như hết chỗ. */
  readonly refuse?: () => boolean;
}

/**
 * `GET /api/events` (052, D-1): luồng `text/event-stream` chỉ chứa tên chủ đề. Đăng ký `{ tool: "app", access: "read" }` nên
 * qua đúng cổng phiên (401) + cổng phân quyền (403) + Host/CSP như mọi `/api/*`. Vượt giới hạn kết nối (10/người, 100 tổng)
 * → `503 { error: "push_unavailable" }` bằng JSON trước khi mở luồng.
 */
export function registerPushApi(api: ApiRouter, deps: PushApiDeps): void {
  const { hub } = deps;
  api.route("GET", "/api/events", { tool: "app", access: "read" }, (c) => {
    const user = currentUserOf(c);
    const access = userAccessOf(c);
    if (!user || !access) return c.json({ error: "unauthenticated" }, 401);
    if (deps.refuse?.() || !hub.canOpen(user.userId)) return c.json({ error: "push_unavailable" }, 503);
    const res = streamSSE(c, async (stream) => {
      let end!: () => void;
      const ended = new Promise<void>((resolve) => (end = resolve));
      stream.onAbort(end);
      let release: (() => void) | undefined;
      const opened = hub.open(pushSubjectOf(user, access), {
        write: (chunk) => {
          void stream.write(chunk).catch(() => {
            release?.();
            end();
          });
        },
        close: end,
      });
      if (!opened.ok) return; // đua giới hạn giữa canOpen và open: luồng rỗng đóng ngay, client nối lại có backoff
      release = opened.close;
      await ended;
      opened.close(); // client ngắt hoặc server đóng: bỏ khỏi trạm (idempotent)
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  });
}
