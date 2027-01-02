import path from "node:path";
import { describe, expect, it } from "vitest";
import { deployShortcutCommand } from "./domain/deploy-shortcut.ts";
import { serializeServiceConfig } from "./domain/service-config.ts";
import { servicePlatform } from "./domain/service-platform.ts";
import { RestartService } from "./restart-service.ts";
import { StartService } from "./start-service.ts";
import { StatusService } from "./status-service.ts";
import { StopService } from "./stop-service.ts";
import { FakeInstallFiles } from "./testing/fakes.ts";
import { makeFakes, SERVICE_CONFIG } from "./testing/setup.ts";
import { UninstallService } from "./uninstall-service.ts";

const ROOT = "/Users/an/bridge-tools";
const ID = "20261203-101500";

function setup() {
  const f = makeFakes();
  const files = new FakeInstallFiles(f.log, path.posix);
  files.seed(`${ROOT}/service.json`, serializeServiceConfig({ ...SERVICE_CONFIG, nodePath: "/usr/local/bin/node" }));
  files.seed(`${ROOT}/current.txt`, ID);
  files.seed(`${ROOT}/releases/${ID}/build-info.json`, JSON.stringify({ version: ID, commit: null, builtAt: "2026-12-03T10:15:00Z" }));
  f.scheduler.state = "ready";
  f.scheduler.lastRunUnknown = true;
  const deps = { ...f, files, platform: servicePlatform("darwin")! };
  const stop = new StopService(deps);
  const start = new StartService(deps);
  return { ...f, files, stop, start, restart: new RestartService(stop, start), status: new StatusService(deps), uninstall: new UninstallService(deps) };
}

describe("Lệnh vận hành trên macOS (179, AC-5)", () => {
  it("start, stop, restart: dòng và mã thoát như Windows", async () => {
    const s = setup();
    s.probe.set("none", "app");
    expect(await s.start.execute(ROOT)).toEqual({ lines: [`[service] OK start release=${ID} port=4317`], exitCode: 0 });
    s.probe.set("none");
    s.processes.pids = [7];
    expect(await s.stop.execute(ROOT)).toEqual({ lines: ["[service] OK stop"], exitCode: 0 });
    expect(s.processes.killed).toEqual([7]);
    expect(await s.stop.execute(ROOT)).toEqual({ lines: ["[service] OK stop already_stopped"], exitCode: 0 });
    s.probe.set("none", "app");
    expect(await s.restart.execute(ROOT)).toEqual({ lines: ["[service] OK stop already_stopped", `[service] OK start release=${ID} port=4317`], exitCode: 0 });
  });

  it("start_timeout chỉ log bằng đường dẫn posix", async () => {
    const s = setup();
    expect(await s.start.execute(ROOT)).toEqual({ lines: ["[service] FAIL start start_timeout", `[service] log=${ROOT}/logs/service.log`], exitCode: 1 });
  });

  it("LaunchAgent bị tắt: status task=disabled, start kèm dòng chỉ chỗ bật lại", async () => {
    const s = setup();
    s.scheduler.state = "disabled";
    expect((await s.status.execute(ROOT)).lines[0]).toContain("task=disabled");
    const r = await s.start.execute(ROOT);
    expect(r.exitCode).toBe(2);
    expect(r.lines[0]).toBe("[service] FAIL start task_disabled");
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1]).toContain("Login Items");
    expect(s.log.some((l) => l.startsWith("task.run"))).toBe(false);
  });

  it("status: last_run=unknown khi đã cài, never khi chưa; mã thoát theo bảng macOS", async () => {
    const s = setup();
    s.scheduler.lastResult = 78;
    expect(await s.status.execute(ROOT)).toEqual({
      lines: [`[service] STATUS task=ready app=down release=${ID} version=${ID} port=4317 last_run=unknown last_result=0x4e:launchd không chạy được node (đường dẫn node đã đổi): cài lại`],
      exitCode: 0,
    });
    s.scheduler.state = "missing";
    s.scheduler.lastRunUnknown = undefined;
    s.scheduler.lastResult = null;
    expect((await s.status.execute("/khong/co")).lines).toEqual(["[service] STATUS task=missing app=down release=none version=unknown port=unknown last_run=never last_result=none"]);
  });

  it("uninstall: gỡ LaunchAgent, giữ thư mục cài, xoá đúng lối tắt của mình", async () => {
    const s = setup();
    const file = "/Users/an/Desktop/Deploy Bridge Tools.command";
    s.folders.desktopDir = "/Users/an/Desktop";
    s.files.seed(file, deployShortcutCommand(ROOT));
    expect(await s.uninstall.execute(ROOT)).toEqual({ lines: ["[service] OK uninstall", `[service] dir=${ROOT}`, "[service] WARN remove_dir_manually"], exitCode: 0 });
    expect(s.files.exists(file)).toBe(false);
    expect(s.scheduler.state).toBe("missing");
    expect(s.files.exists(`${ROOT}/service.json`)).toBe(true);
    expect(await s.uninstall.execute(ROOT)).toEqual({ lines: ["[service] OK uninstall already_removed"], exitCode: 0 });
  });

  it.each([
    ["của thư mục cài khác", deployShortcutCommand("/opt/bt")],
    ["file lạ cùng tên", "#!/bin/sh\necho hi\n"],
  ])("uninstall giữ lối tắt %s", async (_n, text) => {
    const s = setup();
    const file = "/Users/an/Desktop/Deploy Bridge Tools.command";
    s.folders.desktopDir = "/Users/an/Desktop";
    s.files.seed(file, text);
    expect((await s.uninstall.execute(ROOT)).lines).toHaveLength(3);
    expect(s.files.readTextOrNull(file)).toBe(text);
  });

  it("chưa cài: not_installed, exit 2", async () => {
    const s = setup();
    expect(await s.start.execute("/khong/co")).toEqual({ lines: ["[service] FAIL start not_installed"], exitCode: 2 });
    expect(await s.stop.execute("/khong/co")).toEqual({ lines: ["[service] FAIL stop not_installed"], exitCode: 2 });
  });
});
