import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe, ProbeResult } from "./app-probe.port.ts";
import type { Sleeper } from "./sleeper.port.ts";

export const START_TIMEOUT_MS = 60_000;
export const STOP_TIMEOUT_MS = 15_000;
const POLL_INTERVAL_MS = 500;
const PROBE_TIMEOUT_MS = 1_000;

/** Hỏi cổng liên tục tới khi `accept(kết quả)` hoặc hết `timeoutMs` (đo bằng Clock). true = đạt. */
export async function waitForProbe(
  deps: { probe: AppProbe; clock: Clock; sleeper: Sleeper },
  port: number,
  accept: (r: ProbeResult) => boolean,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = deps.clock.now().getTime() + timeoutMs;
  for (;;) {
    if (accept(await deps.probe.responds(port, PROBE_TIMEOUT_MS))) return true;
    if (deps.clock.now().getTime() >= deadline) return false;
    await deps.sleeper.sleep(POLL_INTERVAL_MS);
  }
}
