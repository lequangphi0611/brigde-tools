import path from "node:path";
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
import { macTarZipArchive, TarZipArchive } from "./tar-zip-archive.ts";
import { WindowsAppProcesses } from "./windows-app-processes.ts";
import { WindowsTarZipArchive } from "./windows-tar-zip-archive.ts";

const adapters = (platform: string, files = new FakeInstallFiles([], path.posix)) => platformAdapters({ platform, homedir: "/Users/an", uid: 501, files, sleeper: new FakeSleeper(new ControllableClock()) });

describe("platformAdapters (179)", () => {
  it("darwin: launchd, ps và tar của hệ điều hành", async () => {
    const a = adapters("darwin");
    expect(a.platform.id).toBe("darwin");
    expect(a.scheduler).toBeInstanceOf(LaunchdTaskScheduler);
    expect(a.processes).toBeInstanceOf(PosixAppProcesses);
    expect(a.zip).toBeInstanceOf(TarZipArchive);
    expect(a.zip).not.toBeInstanceOf(WindowsTarZipArchive);
  });
  it("darwin: Desktop, Downloads trong home; không có thư mục thì null (182)", async () => {
    const files = new FakeInstallFiles([], path.posix);
    const { folders } = adapters("darwin", files);
    expect([await folders.desktop(), await folders.downloads()]).toEqual([null, null]);
    files.ensureDir("/Users/an/Desktop");
    files.ensureDir("/Users/an/Downloads");
    expect([await folders.desktop(), await folders.downloads()]).toEqual(["/Users/an/Desktop", "/Users/an/Downloads"]);
  });
  it.each(["win32", "linux"])("%s: bộ PowerShell như trước", (platform) => {
    const a = adapters(platform);
    expect(a.platform.id).toBe("win32");
    expect(a.scheduler).toBeInstanceOf(PowerShellTaskScheduler);
    expect(a.processes).toBeInstanceOf(WindowsAppProcesses);
    expect(a.folders).toBeInstanceOf(PowerShellUserFolders);
    expect(a.zip).toBeInstanceOf(WindowsTarZipArchive);
  });
});

describe("PnpmPackageManager trên macOS (AC-6)", () => {
  const envs: unknown[] = [];
  const exec = async (pnpmPath: string, env?: Record<string, string>) => {
    const calls: Array<[string, readonly string[]]> = [];
    const run: RunProcess = async (exe, args, options) => {
      calls.push([exe, args]);
      envs.push(options?.env);
      return { code: 0, stdout: "", stderr: "" };
    };
    await new PnpmPackageManager({ nodePath: "/usr/local/bin/node", pnpmPath, platform: "darwin", run, appendLog: () => {} }).build("/d", "/l", env);
    return calls;
  };
  it("pnpm.cjs chạy bằng node; standalone không đuôi chạy thẳng", async () => {
    expect(await exec("/x/pnpm.cjs")).toEqual([["/usr/local/bin/node", ["/x/pnpm.cjs", "build"]]]);
    expect(await exec("/Users/an/Library/pnpm/pnpm")).toEqual([["/Users/an/Library/pnpm/pnpm", ["build"]]]);
  });
  it("không có npm_execpath: env pnpm, tìm theo PATH được truyền vào (182)", async () => {
    envs.length = 0;
    expect(await exec("", { PATH: "/opt/homebrew/bin" })).toEqual([["/usr/bin/env", ["pnpm", "build"]]]);
    expect(await exec("")).toHaveLength(1);
    expect(envs).toEqual([{ PATH: "/opt/homebrew/bin" }, undefined]);
  });
});

describe("macTarZipArchive (182)", () => {
  it("/usr/bin/tar với locale UTF-8, cùng đối số như Windows", async () => {
    const calls: Array<[string, readonly string[]]> = [];
    const zip = macTarZipArchive(async (exe, args) => {
      calls.push([exe, args]);
      return { code: 0, stdout: "r/\nr/tệp.txt\n", stderr: "" };
    });
    expect(await zip.list("/dl/x.zip")).toEqual({ ok: true, entries: ["r/", "r/tệp.txt"] });
    expect(await zip.extract("/dl/x.zip", "/rel")).toEqual({ ok: true });
    const prefix = ["LC_ALL=en_US.UTF-8", "/usr/bin/tar"];
    expect(calls).toEqual([
      ["/usr/bin/env", [...prefix, "-tf", "/dl/x.zip"]],
      ["/usr/bin/env", [...prefix, "-xf", "/dl/x.zip", "--strip-components=1", "-C", "/rel"]],
    ]);
  });
});
