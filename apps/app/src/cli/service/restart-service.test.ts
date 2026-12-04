import { describe, expect, it } from "vitest";
import { RestartService } from "./restart-service.ts";
import { StartService } from "./start-service.ts";
import { StopService } from "./stop-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

function setup() {
  const f = makeFakes({ installed: true });
  const stop = new StopService({ scheduler: f.scheduler, processes: f.processes, probe: f.probe, files: f.files, clock: f.clock, sleeper: f.sleeper });
  const start = new StartService({ scheduler: f.scheduler, probe: f.probe, files: f.files, clock: f.clock, sleeper: f.sleeper });
  return { ...f, service: new RestartService(stop, start) };
}

describe("RestartService (AC-17)", () => {
  it("stop rồi start", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.processes.pids = [9];
    // dừng: probe app -> none; start: probe none (trước run) -> app (sau run)
    s.probe.set("app", "none", "none", "app");
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(0);
    expect(r.lines).toEqual(["[service] OK stop", "[service] OK start release=20261203-101500 port=4317"]);
    expect(s.log.filter((l) => l.startsWith("task.") || l.startsWith("kill"))).toEqual(["task.end:Bridge Tools", "kill:9", "task.run:Bridge Tools"]);
  });

  it("stop FAIL thì không start và in dòng FAIL của stop", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.probe.set("app");
    const r = await s.service.execute(ROOT);
    expect(r).toEqual({ lines: ["[service] FAIL stop stop_timeout port=4317"], exitCode: 1 });
    expect(s.log).not.toContain("task.run:Bridge Tools");
  });
});
