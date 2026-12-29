import { AsyncLocalStorage } from "node:async_hooks";
import type { RecordSpeed } from "../../contexts/monitoring/application/record-speed.ts";
import type { ExternalCalls } from "../../shared/ports/external-calls.port.ts";
import type { ApiAround } from "../api-route.ts";
import { UNWATCHED_ROUTES } from "./error-api.ts";

/** Lúc chờ hệ ngoài của một request. Gọi song song nhiều nơi thì khoảng chờ chồng nhau chỉ tính một lần. */
class ExternalWait {
  private running = 0;
  private since = 0;
  private total = 0;

  begin(now: number): void {
    if (this.running++ === 0) this.since = now;
  }
  end(now: number): void {
    if (--this.running === 0) this.total += now - this.since;
  }
  ms(now: number): number {
    return this.total + (this.running > 0 ? now - this.since : 0);
  }
}

/** Phần của `Deps` mà việc đo tốc độ cần (222). */
export interface SpeedWatch {
  /** Móc bao quanh mọi route. */
  readonly around: ApiAround;
  readonly calls: ExternalCalls;
}

/**
 * Đo tốc độ (222, ADR-0086). `around` đo thời gian app xử lý mỗi route, **trừ lúc chờ hệ ngoài**: Jira chậm thì Jira chậm chứ không phải app. Không route
 * nào phải khai gì, vì `calls` bọc mọi cổng hệ ngoài và tự biết request nào đang chờ. Mọi response 401, 403 không tính: gần như luôn là bị chặn ở cổng, rất nhanh, và sẽ làm tỷ lệ chậm trông thấp đi.
 */
export function createSpeedWatch(deps: { record: Pick<RecordSpeed, "record">; monotonicMs?: () => number }): SpeedWatch {
  const { record, monotonicMs = () => performance.now() } = deps;
  const waits = new AsyncLocalStorage<ExternalWait>();

  const around: ApiAround = async (c, route, run) => {
    if (UNWATCHED_ROUTES.has(route.path)) return run();
    const wait = new ExternalWait();
    const started = monotonicMs();
    const done = (failed: boolean): void => {
      const now = monotonicMs();
      record.record({ kind: "request", tool: route.tool, name: `${route.method} ${route.path}`, ms: Math.max(0, now - started - wait.ms(now)), outcome: failed ? "failed" : "ok" });
    };
    let res: Response;
    try {
      res = await waits.run(wait, run);
    } catch (e) {
      done(true);
      throw e;
    }
    if (res.status !== 401 && res.status !== 403) done(res.status >= 500);
    return res;
  };

  const calls: ExternalCalls = {
    start: (service, tool) => {
      const started = monotonicMs();
      const wait = waits.getStore();
      wait?.begin(started);
      let ended = false;
      return (outcome) => {
        if (ended) return;
        ended = true;
        const now = monotonicMs();
        wait?.end(now);
        if (outcome !== "uncounted") record.record({ kind: "external", tool, name: service, ms: now - started, outcome });
      };
    },
  };

  return { around, calls };
}
