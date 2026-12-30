import { Hono } from "hono";
import { z } from "zod";
import type { RecordUsage } from "../contexts/monitoring/application/record-usage.ts";
import type { UsageRepository } from "../contexts/monitoring/application/usage-repository.port.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import { parseVnDate, VN_DATE_MIN, type VnDate } from "../shared/vn-date.ts";

export interface UsageHarness {
  readonly routes: Hono;
  reset(): void;
}

export interface UsageHarnessDeps {
  readonly record: Pick<RecordUsage, "restart">;
  readonly repository: Pick<UsageRepository, "addUse" | "daysSince" | "peaksSince">;
  readonly unitOfWork: UnitOfWork;
  readonly userIdOf: (username: string) => number | null;
  readonly tools: readonly string[];
}

const count = z.number().int().min(0).max(100).default(0);
const seedSchema = z.object({ days: z.array(z.object({ username: z.string(), tool: z.string(), day: z.string(), opens: count, actions: count }).strict()).min(1).max(1000) }).strict();

/**
 * Harness đếm lượt dùng (220). Chỉ lắp ở nhánh fake. `GET /__test__/usage` → `{ days: [{ day, userId, tool, opens, actions }],
 * peaks: [{ day, users, at }] }`, mới nhất trước. `POST /__test__/usage { days: [{ username, tool, day, opens?, actions? }] }` (224) cộng
 * thẳng vào số đếm của ngày VN bất kỳ, không đụng số cùng lúc và danh sách đang dùng; một dòng sai → 400, không ghi gì.
 */
export function usageHarness(deps: UsageHarnessDeps): UsageHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => c.json({ days: deps.repository.daysSince(all), peaks: deps.repository.peaksSince(all) }));
  routes.post("/", async (c) => {
    const body = seedSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const rows = body.data.days.map((d) => ({ ...d, day: parseVnDate(d.day), userId: deps.userIdOf(d.username) }));
    if (rows.some((r) => r.day === null || r.userId === null || !deps.tools.includes(r.tool) || r.opens + r.actions === 0)) return c.json({ error: "bad_request" }, 400);
    deps.unitOfWork.run(() => {
      for (const { day, userId, tool, opens, actions } of rows) {
        for (let i = 0; i < opens; i++) deps.repository.addUse(day!, { userId: userId!, tool, kind: "open" });
        for (let i = 0; i < actions; i++) deps.repository.addUse(day!, { userId: userId!, tool, kind: "action" });
      }
    });
    return c.json({ ok: true });
  });
  return { routes, reset: () => deps.record.restart() };
}
