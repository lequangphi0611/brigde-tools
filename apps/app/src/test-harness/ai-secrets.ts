import { Hono } from "hono";
import { z } from "zod";
import type { InMemoryMasterKeyStore } from "../contexts/ai-secrets/infrastructure/in-memory-master-key-store.ts";

/**
 * Harness Kho bí mật AI (067): điều khiển khoá chủ giả để mô phỏng mất/hỏng. Chỉ lắp ở nhánh fake.
 * `POST /__test__/ai-secrets/master-key { state: "lost" | "corrupt" }` (sai → 400); `/reset` về khoá chủ rỗng.
 */
export interface AiSecretsHarness {
  readonly routes: Hono;
  reset(): void;
}

const bodySchema = z.object({ state: z.enum(["lost", "corrupt"]) }).strict();

export function aiSecretsHarness(masterKeys: InMemoryMasterKeyStore): AiSecretsHarness {
  const routes = new Hono();
  routes.post("/master-key", async (c) => {
    const body = bodySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    if (body.data.state === "lost") masterKeys.lose();
    else masterKeys.corrupt();
    return c.json({ ok: true });
  });
  return { routes, reset: () => masterKeys.lose() };
}
