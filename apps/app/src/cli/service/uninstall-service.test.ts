import { describe, expect, it } from "vitest";
import { UninstallService } from "./uninstall-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

function setup() {
  const f = makeFakes({ installed: true });
  return { ...f, service: new UninstallService({ scheduler: f.scheduler, processes: f.processes, probe: f.probe, files: f.files, clock: f.clock, sleeper: f.sleeper }) };
}

describe("UninstallService (AC-19)", () => {
  it("dừng rồi gỡ task; không xoá file nào", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.processes.pids = [5];
    s.probe.set("app", "none");
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(0);
    expect(r.lines).toEqual(["[service] OK uninstall", `[service] dir=${ROOT}`, "[service] WARN remove_dir_manually"]);
    expect(s.log.filter((l) => l.startsWith("task.") || l.startsWith("kill"))).toEqual(["task.end:Bridge Tools", "kill:5", "task.unregister:Bridge Tools"]);
    expect(s.log.some((l) => l.startsWith("remove:"))).toBe(false);
    expect(s.files.files.has(`${ROOT}\\service.json`)).toBe(true);
  });

  it("task không có: already_removed", async () => {
    const s = setup();
    s.scheduler.state = "missing";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] OK uninstall already_removed"], exitCode: 0 });
    expect(s.log).toEqual([]);
  });

  it("stop_timeout vẫn gỡ task, WARN trước dòng OK", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.probe.set("app");
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(0);
    expect(r.lines.slice(0, 2)).toEqual(["[service] WARN stop_timeout", "[service] OK uninstall"]);
    expect(s.log).toContain("task.unregister:Bridge Tools");
  });

  it("gỡ task bị từ chối: FAIL uninstall unregister_failed code=..., exit 1, không dòng OK", async () => {
    const s = setup();
    s.scheduler.state = "ready";
    s.scheduler.unregisterError = "access_denied";
    expect(await s.service.execute(ROOT)).toEqual({ lines: ["[service] FAIL uninstall unregister_failed code=access_denied"], exitCode: 1 });
    expect(s.scheduler.state).toBe("ready");
  });

  it("stop_timeout rồi gỡ task lỗi: giữ WARN đứng trước dòng FAIL", async () => {
    const s = setup();
    s.scheduler.state = "running";
    s.probe.set("app");
    s.scheduler.unregisterError = "access_denied";
    const r = await s.service.execute(ROOT);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual(["[service] WARN stop_timeout", "[service] FAIL uninstall unregister_failed code=access_denied"]);
  });
});
