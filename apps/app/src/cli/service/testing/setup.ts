import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { serializeServiceConfig, type ServiceConfig } from "../domain/service-config.ts";
import { parseCurrentRelease } from "../domain/release-id.ts";
import {
  FakeAppProbe,
  FakeAppProcesses,
  FakeConfirm,
  FakeDatabaseBackup,
  FakeDirLock,
  FakeInstallFiles,
  FakePackageManager,
  FakeSleeper,
  FakeTaskScheduler,
  FakeUserFolders,
  FakeZipArchive,
  type OpLog,
} from "./fakes.ts";

export const ROOT = "C:\\tools\\bridge-tools";
export const SERVICE_CONFIG: ServiceConfig = { port: 4317, nodePath: "C:\\node\\node.exe", taskName: "Bridge Tools", env: { GH_HOST: "gh.corp" }, installedAt: "2026-12-03T10:15:00.000Z" };

/** Bộ fake đã nối chung một nhật ký thao tác; `installed` dựng sẵn service.json + current.txt + build-info của release. */
export function makeFakes(options: { installed?: boolean } = {}) {
  const log: OpLog = [];
  const clock = new ControllableClock();
  const scheduler = new FakeTaskScheduler(log);
  const processes = new FakeAppProcesses(log);
  const probe = new FakeAppProbe(["none"], log);
  const files = new FakeInstallFiles(log);
  const packages = new FakePackageManager(log);
  const sleeper = new FakeSleeper(clock);
  const zip = new FakeZipArchive(files, log);
  const folders = new FakeUserFolders();
  const confirm = new FakeConfirm(log);
  const database = new FakeDatabaseBackup(log);
  const dirLock = new FakeDirLock(log);
  if (options.installed) {
    files.seed(`${ROOT}\\service.json`, serializeServiceConfig(SERVICE_CONFIG));
    files.seed(`${ROOT}\\current.txt`, "20261203-101500\n");
    files.seed(`${ROOT}\\releases\\20261203-101500\\build-info.json`, JSON.stringify({ version: "20261203-101500", commit: null, builtAt: "2026-12-03T10:15:00Z" }));
    scheduler.state = "ready";
  }
  return { log, clock, scheduler, processes, probe, files, packages, sleeper, zip, folders, confirm, database, dirLock };
}

/**
 * Mô phỏng app theo task: `end` -> cổng hết app; `run` -> nếu release trong current.txt không nằm trong `broken` thì cổng có app
 * và `buildVersion` = id release đó (không thì cổng vẫn trống). Gọi sau khi dựng fake.
 */
export function simulateApp(f: ReturnType<typeof makeFakes>, options: { broken?: ReadonlySet<string>; running?: boolean; currentTxt?: string } = {}): void {
  const currentTxt = options.currentTxt ?? `${ROOT}\\current.txt`;
  const broken = options.broken ?? new Set<string>();
  if (options.running) {
    const current = parseCurrentRelease(f.files.readTextOrNull(currentTxt));
    f.scheduler.state = "running";
    f.probe.set("app");
    f.probe.version = current.ok ? current.id : null;
  }
  f.scheduler.onEnd = () => {
    f.probe.set("none");
    f.probe.version = null;
  };
  f.scheduler.onRun = () => {
    const current = parseCurrentRelease(f.files.readTextOrNull(currentTxt));
    if (!current.ok || broken.has(current.id)) return;
    f.probe.set("app");
    f.probe.version = current.id;
  };
}
