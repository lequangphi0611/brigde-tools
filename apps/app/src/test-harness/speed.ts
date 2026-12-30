import { Hono } from "hono";
import { z } from "zod";
import type { RecordSpeed } from "../contexts/monitoring/application/record-speed.ts";
import type { SpeedRepository } from "../contexts/monitoring/application/speed-repository.port.ts";
import { machineDayOf } from "../contexts/monitoring/domain/machine.ts";
import { addTiming, hourOf, NO_TIMINGS, type SpeedTotals } from "../contexts/monitoring/domain/speed.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import { VN_DATE_MIN, vnDateOf, type VnDate } from "../shared/vn-date.ts";

export interface SpeedHarness {
  readonly routes: Hono;
  reset(): void;
}

export interface SpeedHarnessDeps {
  readonly record: Pick<RecordSpeed, "flush" | "restart">;
  readonly repository: Pick<SpeedRepository, "hoursSince" | "daysSince" | "machineSince" | "add" | "addMachine">;
  readonly unitOfWork: UnitOfWork;
  readonly tools: readonly string[];
}

const instant = z.string().datetime();
const bytes = z.number().int().min(0);
const name = z.string().min(1).max(200);
const series = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("request"), name }),
  z.object({ kind: z.literal("external"), name: z.enum(["github", "jira", "slack", "ai"]) }),
  z.object({ kind: z.literal("wait"), name: z.enum(["translate", "stall"]) }),
]);
const timing = z.object({ at: instant, tool: z.string(), kind: z.string(), name, ms: z.number().int().min(0), outcome: z.enum(["ok", "failed", "limited"]).default("ok"), times: z.number().int().min(1).max(5000).default(1) }).strict();
const reading = z
  .object({ at: instant, cpuPercent: z.number().min(0).max(100).nullable(), ramUsedBytes: bytes, ramTotalBytes: bytes, appRamBytes: bytes, diskFreeBytes: bytes.nullable(), diskTotalBytes: bytes.nullable(), dbBytes: bytes.nullable().default(null) })
  .strict();
const seedSchema = z.object({ timings: z.array(timing).max(1000).default([]), machine: z.array(reading).max(400).default([]) }).strict();

/**
 * Harness số đo tốc độ (222). Chỉ lắp ở nhánh fake. `GET /__test__/speed` ghi ngay các số đang gộp rồi trả `{ hours, days, machine }`, mới nhất trước.
 * App fake không đọc máy nên `machine` chỉ có thứ được dựng. `POST /__test__/speed { timings: [{ at, tool, kind, name, ms, outcome?, times? }], machine:
 * [{ at, cpuPercent, … }] }` (226) cộng thẳng số đo và số của máy ở giờ bất kỳ; một dòng sai → 400, không ghi gì.
 */
export function speedHarness(deps: SpeedHarnessDeps): SpeedHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => {
    deps.record.flush();
    return c.json({ hours: deps.repository.hoursSince(all), days: deps.repository.daysSince(all), machine: deps.repository.machineSince(all) });
  });
  routes.post("/", async (c) => {
    const body = seedSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const { timings, machine } = body.data;
    const rows = timings.map((t) => ({ ...t, series: series.safeParse({ kind: t.kind, name: t.name }) }));
    if (rows.some((r) => !r.series.success || !deps.tools.includes(r.tool))) return c.json({ error: "bad_request" }, 400);
    deps.unitOfWork.run(() => {
      for (const r of rows) {
        let totals: SpeedTotals = NO_TIMINGS;
        for (let i = 0; i < r.times; i++) totals = addTiming(totals, r.ms, r.outcome);
        deps.repository.add({ hour: hourOf(new Date(r.at)), tool: r.tool, ...r.series.data!, ...totals });
      }
      const inOrder = [...machine].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)); // số mới nhất của ngày là của lần đọc sau
      for (const { at, ...read } of inOrder) deps.repository.addMachine(machineDayOf(vnDateOf(new Date(at)), new Date(at).toISOString(), { ...read, longestStallMs: 0 }));
    });
    return c.json({ ok: true });
  });
  return { routes, reset: () => deps.record.restart() };
}
