import { Hono } from "hono";
import type { NotifySevere } from "../contexts/monitoring/application/notify-severe.ts";

export interface AttentionHarness {
  readonly routes: Hono;
  reset(): void;
}

/**
 * Harness việc nặng (227). Chỉ lắp ở nhánh fake, nơi không có nhịp 5 phút. `POST /__test__/attention/check` chạy đúng một lượt xét như app thật và trả
 * `{ notified }` = số việc vừa báo; thông báo nằm ở `GET /__test__/toasts`. Dựng việc bằng `/__test__/errors`, `/__test__/speed`, `/__test__/backup-status`.
 */
export function attentionHarness({ notify }: { readonly notify: Pick<NotifySevere, "run" | "restart"> }): AttentionHarness {
  const routes = new Hono();
  routes.post("/check", async (c) => c.json({ notified: await notify.run() }));
  return { routes, reset: () => notify.restart() };
}
