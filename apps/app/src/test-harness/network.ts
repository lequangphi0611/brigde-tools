import { Hono } from "hono";
import { z } from "zod";
import { LOOPBACK_MODE, parseLanHosts, type NetworkMode } from "../shared/infrastructure/network-mode.ts";

/**
 * Chế độ mạng của app fake (032, D-7). Chỉ đổi allowlist `Host` và địa chỉ chia sẻ trong bộ nhớ; KHÔNG BAO GIỜ đổi bind
 * (app fake luôn nghe `127.0.0.1`, D-3). `/reset` về loopback.
 */
export class HarnessNetwork {
  private mode: NetworkMode = LOOPBACK_MODE;
  get = (): NetworkMode => this.mode;
  set(mode: NetworkMode): void {
    this.mode = mode;
  }
  reset(): void {
    this.mode = LOOPBACK_MODE;
  }
}

const bodySchema = z.object({ lanHosts: z.array(z.unknown()).nullable() }).strict();

/** `POST /network` body `{ lanHosts: string[] | null }`: `null` → loopback; mảng không rỗng, host hợp lệ như D-1 → lan; sai → 400 `invalid_body`. */
export function networkRoutes(network: HarnessNetwork): Hono {
  const r = new Hono();
  r.post("/network", async (c) => {
    const raw: unknown = await c.req.json().catch(() => undefined);
    const body = bodySchema.safeParse(raw);
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    if (body.data.lanHosts === null) {
      network.reset();
      return c.json({ ok: true });
    }
    const parsed = parseLanHosts(body.data.lanHosts);
    if (!parsed.ok || parsed.hosts.length === 0) return c.json({ error: "invalid_body" }, 400);
    network.set({ kind: "lan", hosts: parsed.hosts });
    return c.json({ ok: true });
  });
  return r;
}
