import { describe, expect, it } from "vitest";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { FakeInstallFiles, FakeSleeper } from "../testing/fakes.ts";
import { LaunchdTaskScheduler } from "./launchd-task-scheduler.ts";
import { platformAdapters } from "./platform-adapters.ts";
import { PnpmPackageManager } from "./pnpm-package-manager.ts";
import { PosixAppProcesses } from "./posix-app-processes.ts";
import { PowerShellTaskScheduler } from "./powershell-task-scheduler.ts";
import { PowerShellUserFolders } from "./powershell-user-folders.ts";
import type { RunProcess } from "./run-process.ts";
import { WindowsAppProcesses } from "./windows-app-processes.ts";

const adapters = (platform: string) => platformAdapters({ platform, homedir: "/Users/an", uid: 501, files: new FakeInstallFiles(), sleeper: new FakeSleeper(new ControllableClock()) });

describe("platformAdapters (179)", () => {
  it("darwin: launchd và ps, chưa có thư mục người dùng", async () => {
    const a = adapters("darwin");
    expect(a.platform.id).toBe("darwin");
    expect(a.scheduler).toBeInstanceOf(LaunchdTaskScheduler);
    expect(a.processes).toBeInstanceOf(PosixAppProcesses);
    expect([await a.folders.desktop(), await a.folders.downloads()]).toEqual([null, null]);
  });
  it.each(["win32", "linux"])("%s: bộ PowerShell như trước", (platform) => {
    const a = adapters(platform);
    expect(a.platform.id).toBe("win32");
    expect(a.scheduler).toBeInstanceOf(PowerShellTaskScheduler);
    expect(a.processes).toBeInstanceOf(WindowsAppProcesses);
    expect(a.folders).toBeInstanceOf(PowerShellUserFolders);
  });
});

describe("PnpmPackageManager trên macOS (AC-6)", () => {
  const exec = async (pnpmPath: string) => {
    const calls: Array<[string, readonly string[]]> = [];
    const run: RunProcess = async (exe, args) => {
      calls.push([exe, args]);
      return { code: 0, stdout: "", stderr: "" };
    };
    await new PnpmPackageManager({ nodePath: "/usr/local/bin/node", pnpmPath, platform: "darwin", run, appendLog: () => {} }).build("/d", "/l");
    return calls;
  };
  it("pnpm.cjs chạy bằng node; standalone không đuôi chạy thẳng", async () => {
    expect(await exec("/x/pnpm.cjs")).toEqual([["/usr/local/bin/node", ["/x/pnpm.cjs", "build"]]]);
    expect(await exec("/Users/an/Library/pnpm/pnpm")).toEqual([["/Users/an/Library/pnpm/pnpm", ["build"]]]);
  });
});
