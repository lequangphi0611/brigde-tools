import { Hono } from "hono";
import { z } from "zod";
import { GATEWAY_UNREACHABLE, type GatewayUnreachable } from "../contexts/ai-secrets/domain/ai-connection.ts";
import type { FakeAiGateway } from "../contexts/ai-secrets/infrastructure/fake-ai-gateway.ts";
import type { InMemoryMasterKeyStore } from "../contexts/ai-secrets/infrastructure/in-memory-master-key-store.ts";

/**
 * Harness Kho bí mật AI. Chỉ lắp ở nhánh fake. Không phát tín hiệu đẩy.
 * - (067) `POST /__test__/ai-secrets/master-key { state: "lost" | "corrupt" }` (sai → 400): mô phỏng mất/hỏng khoá chủ giả.
 * - (068, D-6) `POST /__test__/ai-secrets/gateway` đặt kịch bản `FakeAiGateway` (sai → 400 `invalid_body`; không xoá bộ đếm);
 *   `GET /__test__/ai-secrets/gateway` → `{ calls, lastAuthHeader }` (không token, không URL).
 * `/reset`: khoá chủ rỗng, gateway về `{ models: [] }`, `calls = 0`, `lastAuthHeader = null`.
 */
export interface AiSecretsHarness {
  readonly routes: Hono;
  reset(): void;
}

const masterKeySchema = z.object({ state: z.enum(["lost", "corrupt"]) }).strict();

const gatewaySchema = z.union([
  z.object({ models: z.array(z.string()), acceptToken: z.string().optional() }).strict(),
  z.object({ status: z.number().int().min(300).max(599) }).strict(),
  z.object({ unreachable: z.enum(GATEWAY_UNREACHABLE as [GatewayUnreachable, ...GatewayUnreachable[]]) }).strict(),
  z.object({ badResponse: z.literal(true) }).strict(),
]);

export function aiSecretsHarness(masterKeys: InMemoryMasterKeyStore, gateway: FakeAiGateway): AiSecretsHarness {
  const routes = new Hono();
  routes.post("/master-key", async (c) => {
    const body = masterKeySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    if (body.data.state === "lost") masterKeys.lose();
    else masterKeys.corrupt();
    return c.json({ ok: true });
  });
  routes.post("/gateway", async (c) => {
    const body = gatewaySchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const s = body.data;
    gateway.setScript("models" in s ? { models: s.models, ...(s.acceptToken !== undefined ? { acceptToken: s.acceptToken } : {}) } : s);
    return c.json({ ok: true });
  });
  routes.get("/gateway", (c) => c.json(gateway.stats()));
  return {
    routes,
    reset: () => {
      masterKeys.lose();
      gateway.reset();
    },
  };
}
