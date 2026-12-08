import { Hono } from "hono";
import { z } from "zod";
import type { Database } from "../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../shared/testing/clear-storage.ts";
import type { ControllableClock } from "../shared/testing/controllable-clock.ts";
import { translatorHarness, type TranslatorHarnessDeps } from "../tools/translator/test-harness/routes.ts";
import type { HarnessBuildInfo } from "./harness-build-info.ts";
import type { IdentityHarness } from "./identity.ts";

/**
 * API điều khiển CHỈ dành cho e2e. Chỉ được mount khi APP_ADAPTERS=fake (xem main.ts).
 * Gốc giữ `/reset`, `/clock`, `/build-info`; route của tool mount từ `tools/<tool>/test-harness/routes.ts`.
 */
const buildInfoSchema = z.object({ version: z.string().min(1), commit: z.string().min(1).nullable() }).strict();

export function testHarnessRoutes(deps: TranslatorHarnessDeps & {
  storage: Database;
  clock: ControllableClock;
  buildInfo: HarnessBuildInfo;
  identity: IdentityHarness;
}) {
  const r = new Hono();
  const translator = translatorHarness(deps);
  r.post("/reset", async (c) => {
    deps.clock.reset();
    await translator.resetBeforeStorage();
    clearAllTables(deps.storage);
    deps.buildInfo.reset();
    translator.resetAfterStorage();
    deps.identity.reset(); // 029: xoá đếm đăng nhập sai, địa chỉ giả, tạo lại admin mặc định
    return c.json({ ok: true });
  });
  /** Đặt BuildInfo của app fake (020a): body `{ version, commit }` hoặc `null`/rỗng (về `dev`); sai dạng → 400; `/reset` về `dev`. */
  r.post("/build-info", async (c) => {
    const text = await c.req.text();
    let raw: unknown = null;
    if (text.trim() !== "") {
      try {
        raw = JSON.parse(text);
      } catch {
        return c.json({ error: "invalid_json" }, 400);
      }
    }
    if (raw === null) {
      deps.buildInfo.set(null);
      return c.json({ ok: true });
    }
    const body = buildInfoSchema.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.buildInfo.set(body.data);
    return c.json({ ok: true });
  });
  r.post("/clock", async (c) => {
    const { now } = await c.req.json<{ now: string }>();
    deps.clock.set(now);
    return c.json({ ok: true });
  });
  r.route("/identity", deps.identity.routes);
  r.route("/", translator.routes);
  return r;
}
