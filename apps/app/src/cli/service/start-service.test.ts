import { describe, expect, it } from "vitest";
import { StartService } from "./start-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

function setup() {
  const f = makeFakes({ installed: true });
  return { ...f, service: new StartService({ scheduler: f.scheduler, probe: f.probe, files: f.files, clock: f.clock, sleeper: f.sleeper }) };
}

describe("StartService (AC-16)", () => {
  it("run task rồi chờ app trả lời: OK start release port", async () => {
    const s = setup();
    s.probe.set("none", "none", "app");
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] OK start release=20261203-101500 port=4317"], exitCode: 0 });
    expect(s.log).toContain("task.run:Bridge Tools");
  });

  it("app đã trả lời và task đang chạy: already_running, không run", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.probe.set("app");
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] OK start already_running"], exitCode: 0 });
    expect(s.log).not.toContain("task.run:Bridge Tools");
  });

  it("app trả lời nhưng task không chạy: running_outside_task, exit 2, không run", async () => {
    const s = setup();
    s.probe.set("app");
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL start running_outside_task port=4317"], exitCode: 2 });
    expect(s.log).not.toContain("task.run:Bridge Tools");
  });

  it("task bị tắt: task_disabled, exit 2", async () => {
    const s = setup();
    s.scheduler.state = "disabled";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL start task_disabled"], exitCode: 2 });
  });

  it("cổng bị chương trình khác chiếm: port_in_use, exit 2", async () => {
    const s = setup();
    s.probe.set("other");
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL start port_in_use port=4317"], exitCode: 2 });
  });

  it("không trả lời sau 60 giây: start_timeout kèm dòng log=, exit 1", async () => {
    const s = setup();
    const r = await s.service.execute(ROOT);
    expect(r).toEqual({ lines: ["[service] FAIL start start_timeout", `[service] log=${ROOT}\\logs\\service.log`], exitCode: 1 });
    expect(s.clock.now().getTime() - new Date("2026-12-01T03:00:00Z").getTime()).toBeGreaterThanOrEqual(60_000);
  });

  it("run bị từ chối: run_task code, exit 1", async () => {
    const s = setup();
    s.scheduler.runError = "access_denied";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL start run_task code=access_denied"], exitCode: 1 });
  });

  it("chưa cài: not_installed, exit 2", async () => {
    const s = setup();
    s.scheduler.state = "missing";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL start not_installed"], exitCode: 2 });
  });
});
