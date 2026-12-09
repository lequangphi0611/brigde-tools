import { Hono } from "hono";
import { z } from "zod";
import type { PushHub } from "../server/push/push-hub.ts";

/** Phần của trạm đẩy mà harness dùng (khai báo cấu trúc để test bằng bản giả). */
export type PushHarnessHub = Pick<PushHub, "signal" | "allTopics" | "list" | "closeAll" | "revalidate">;

export interface PushHarness {
  /** Mount ở `/__test__/push`. */
  readonly routes: Hono;
  /** Cờ từ chối: `GET /api/events` trả 503 `push_unavailable`. */
  isRefusing(): boolean;
  /** `/__test__/reset`: đóng mọi luồng và tắt từ chối. */
  reset(): void;
  /** Phát mọi chủ đề + kiểm lại mọi kết nối (D-9): route harness đổi trạng thái ngoài luồng ứng dụng gọi sau khi xong. */
  signalAllAndRevalidate(): void;
  /** Như route ghi `app`/`admin` thật: chỉ chủ đề quản trị + kiểm lại kết nối (route tài khoản/phiên/quyền của harness). */
  signalAdminAndRevalidate(): void;
}

const signalSchema = z.object({ topics: z.union([z.literal("all"), z.array(z.string())]) }).strict();
const refuseSchema = z.object({ refuse: z.boolean() }).strict();

/**
 * Khung harness của luồng đẩy (052, D-9), chỉ mount khi `APP_ADAPTERS=fake`. Điều khiển: phát tín hiệu qua đúng đường lọc
 * người nhận của tín hiệu thật, xem/đóng kết nối, từ chối kết nối mới.
 */
export function pushHarness(hub: PushHarnessHub): PushHarness {
  let refusing = false;
  const r = new Hono();
  r.post("/signal", async (c) => {
    const body = signalSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const known = hub.allTopics();
    const topics = body.data.topics === "all" ? known : body.data.topics;
    if (topics.some((t) => !known.includes(t))) return c.json({ error: "unknown_topic" }, 400);
    hub.signal(topics);
    return c.json({ ok: true });
  });
  r.get("/connections", (c) => c.json({ connections: hub.list() }));
  r.post("/drop", (c) => {
    hub.closeAll();
    return c.json({ ok: true });
  });
  r.post("/refuse", async (c) => {
    const body = refuseSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    refusing = body.data.refuse;
    return c.json({ ok: true });
  });
  return {
    routes: r,
    isRefusing: () => refusing,
    reset() {
      refusing = false;
      hub.closeAll();
    },
    signalAllAndRevalidate() {
      hub.signal(hub.allTopics());
      hub.revalidate();
    },
    signalAdminAndRevalidate() {
      hub.signal(["admin.members", "admin.invites"]);
      hub.revalidate();
    },
  };
}
