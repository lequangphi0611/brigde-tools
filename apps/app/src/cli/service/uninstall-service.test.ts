import { describe, expect, it } from "vitest";
import { UninstallService } from "./uninstall-service.ts";
import { makeFakes, ROOT } from "./testing/setup.ts";

function setup() {
  const f = makeFakes({ installed: true });
  return { ...f, service: new UninstallService({ scheduler: f.scheduler, processes: f.processes, probe: f.probe, files: f.files, clock: f.clock, sleeper: f.sleeper, folders: f.folders }) };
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

  describe("lối tắt Desktop (AC-16)", () => {
    const FILE = "C:\\Users\\u\\Desktop\\Deploy Bridge Tools.cmd";
    const own = (root: string) => ["@echo off", "rem bridge-tools-deploy-shortcut", "title Deploy Bridge Tools", "chcp 65001 >nul", `call "${root}\\bridge-tools.cmd" deploy`, "echo.", "pause", ""].join("\r\n");

    it("xoá file của mình (đánh dấu + đúng installRoot)", async () => {
      const s = setup();
      s.files.seed(FILE, own(ROOT));
      const r = await s.service.execute(ROOT);
      expect(r.lines).toEqual(["[service] OK uninstall", `[service] dir=${ROOT}`, "[service] WARN remove_dir_manually"]);
      expect(s.files.files.has(FILE)).toBe(false);
    });
    it("file lạ cùng tên hoặc của installRoot khác: giữ nguyên, không WARN", async () => {
      const s = setup();
      s.files.seed(FILE, "@echo off\r\necho của người dùng\r\n");
      expect((await s.service.execute(ROOT)).lines).toHaveLength(3);
      expect(s.files.files.has(FILE)).toBe(true);
      const t = setup();
      t.files.seed(FILE, own("D:\\khác"));
      await t.service.execute(ROOT);
      expect(t.files.files.has(FILE)).toBe(true);
    });
    it("xoá lỗi: WARN desktop_shortcut_left; Desktop null: bỏ qua", async () => {
      const s = setup();
      s.files.seed(FILE, own(ROOT));
      s.files.failOn("removefile:C:\\Users\\u\\Desktop");
      const r = await s.service.execute(ROOT);
      expect(r.exitCode).toBe(0);
      expect(r.lines.at(-1)).toBe("[service] WARN desktop_shortcut_left");
      const t = setup();
      t.folders.desktopDir = null;
      expect((await t.service.execute(ROOT)).lines).toHaveLength(3);
    });
  });
});
