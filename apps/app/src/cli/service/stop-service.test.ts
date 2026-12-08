import { beforeEach, describe, expect, it } from "vitest";
import { ControllableClock } from "../../shared/testing/controllable-clock.ts";
import { serializeServiceConfig } from "./domain/service-config.ts";
import { StopService } from "./stop-service.ts";
import { FakeAppProbe, FakeAppProcesses, FakeInstallFiles, FakeSleeper, FakeTaskScheduler, type OpLog } from "./testing/fakes.ts";

const ROOT = "C:\\tools\\bridge-tools";
const CFG = { port: 4317, nodePath: "N", taskName: "Bridge Tools", env: {}, installedAt: "2026-12-03T10:15:00.000Z" };

function setup() {
  const log: OpLog = [];
  const clock = new ControllableClock();
  const scheduler = new FakeTaskScheduler(log);
  const processes = new FakeAppProcesses(log);
  const probe = new FakeAppProbe(["none"], log);
  const files = new FakeInstallFiles(log);
  files.seed(`${ROOT}\\service.json`, serializeServiceConfig(CFG));
  const service = new StopService({ scheduler, processes, probe, files, clock, sleeper: new FakeSleeper(clock) });
  return { log, scheduler, processes, probe, files, service, clock };
}

describe("StopService (AC-15)", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it("end task, kill cây pid còn sót, chờ cổng đóng: OK stop", async () => {
    s.scheduler.state = "running";
    s.processes.pids = [4100];
    s.probe.set("app", "app", "none");
    const r = await s.service.execute(ROOT);
    expect(r).toEqual({ lines: ["[service] OK stop"], exitCode: 0 });
    expect(s.log.filter((l) => !l.startsWith("probe"))).toEqual(["task.end:Bridge Tools", "kill:4100"]);
  });

  it("pid không còn sau end thì không kill", async () => {
    s.scheduler.state = "running";
    s.processes.pids = [4100];
    const end = s.scheduler.end.bind(s.scheduler);
    s.scheduler.end = async (n) => {
      await end(n);
      s.processes.pids = [];
    };
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(0);
    expect(s.processes.killed).toEqual([]);
  });

  it("task không chạy và không có process: already_stopped, không đụng gì", async () => {
    s.scheduler.state = "ready";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] OK stop already_stopped"], exitCode: 0 });
    expect(s.log).toEqual([]);
  });

  it("task đã ready nhưng còn node mồ côi: vẫn kill", async () => {
    s.scheduler.state = "ready";
    s.processes.pids = [77];
    const r = await s.service.execute(ROOT);
    expect(r.lines).toEqual(["[service] OK stop"]);
    expect(s.processes.killed).toEqual([77]);
    expect(s.log).not.toContain("task.end:Bridge Tools");
  });

  it("15 giây sau cổng vẫn có app: stop_timeout, exit 1", async () => {
    s.scheduler.state = "running";
    s.probe.set("app");
    const r = await s.service.execute(ROOT);
    expect(r).toEqual({ lines: ["[service] FAIL stop stop_timeout port=4317"], exitCode: 1 });
    expect(s.clock.now().getTime() - new Date(ControllableClock.INITIAL).getTime()).toBeGreaterThanOrEqual(15_000);
  });

  it("chưa cài: not_installed, exit 2", async () => {
    s.scheduler.state = "missing";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL stop not_installed"], exitCode: 2 });
    s.files.files.clear();
    s.scheduler.state = "ready";
    expect((await s.service.execute(ROOT)).lines).toEqual(["[service] FAIL stop not_installed"]);
  });
});
