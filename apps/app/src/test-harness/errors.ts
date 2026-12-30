import { Hono } from "hono";
import { z } from "zod";
import type { ErrorLogRepository } from "../contexts/monitoring/application/error-log-repository.port.ts";
import type { RecordErrors } from "../contexts/monitoring/application/record-errors.ts";
import { errorCodeOf, type ErrorEvent } from "../contexts/monitoring/domain/app-error.ts";
import type { UnitOfWork } from "../shared/ports/unit-of-work.port.ts";
import { VN_DATE_MIN, vnDateOf, type VnDate } from "../shared/vn-date.ts";

export interface ErrorsHarness {
  readonly routes: Hono;
  reset(): void;
}

export interface ErrorsHarnessDeps {
  readonly record: Pick<RecordErrors, "flush" | "restart">;
  readonly repository: Pick<ErrorLogRepository, "eventsSince" | "daysSince" | "addEvent" | "addCount">;
  readonly unitOfWork: UnitOfWork;
  readonly userIdOf: (username: string) => number | null;
  readonly tools: readonly string[];
}

const instant = z.string().datetime();
const seedSchema = z
  .object({
    events: z
      .array(
        z
          .object({
            username: z.string().nullable(),
            tool: z.string(),
            kind: z.enum(["system", "external", "web", "input"]),
            code: z.string(),
            detail: z.string().optional(),
            source: z.string().min(1).max(200).default("harness"),
            at: instant,
            until: instant.optional(),
            count: z.number().int().min(1).max(1000).default(1),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();

/**
 * Harness sổ lỗi (221). Chỉ lắp ở nhánh fake. `GET /__test__/errors` ghi ngay các lỗi đang chờ rồi trả `{ events: [{ day, userId, tool, kind, code,
 * source, firstAt, lastAt, count }], days: [{ day, userId, tool, kind, code, count }] }`, mới nhất trước. `POST /__test__/errors { events: [{ username |
 * null, tool, kind, code, detail?, source?, at, until?, count? }] }` (225) thêm thẳng từng dòng chi tiết và số đếm ngày ở giờ bất kỳ, không gộp với
 * dòng đã có; một dòng sai (người, tool, mã lạ, `until` trước `at` hay sang ngày VN khác) → 400, không ghi gì.
 */
export function errorsHarness(deps: ErrorsHarnessDeps): ErrorsHarness {
  const routes = new Hono();
  const all = VN_DATE_MIN as VnDate;
  routes.get("/", (c) => {
    deps.record.flush();
    return c.json({ events: deps.repository.eventsSince(all), days: deps.repository.daysSince(all) });
  });
  routes.post("/", async (c) => {
    const body = seedSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "bad_request" }, 400);
    const events: ErrorEvent[] = [];
    for (const { username, tool, kind, code, detail, source, at, until = at, count } of body.data.events) {
      const [first, last] = [new Date(at), new Date(until)];
      const userId = username === null ? null : deps.userIdOf(username);
      const known = (username === null || userId !== null) && deps.tools.includes(tool) && errorCodeOf(code, detail) === (detail === undefined ? code : `${code}:${detail}`);
      if (!known || last < first || vnDateOf(first) !== vnDateOf(last)) return c.json({ error: "bad_request" }, 400);
      events.push({ userId, tool, kind, code: errorCodeOf(code, detail), source, day: vnDateOf(first), firstAt: first.toISOString(), lastAt: last.toISOString(), count });
    }
    deps.unitOfWork.run(() => {
      for (const event of events) {
        deps.repository.addEvent(event);
        deps.repository.addCount(event.day, event, event.count);
      }
    });
    return c.json({ ok: true });
  });
  return { routes, reset: () => deps.record.restart() };
}
