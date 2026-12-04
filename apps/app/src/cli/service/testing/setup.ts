import { ControllableClock } from "../../../test-harness/fakes.ts";
import { serializeServiceConfig, type ServiceConfig } from "../domain/service-config.ts";
import { FakeAppProbe, FakeAppProcesses, FakeInstallFiles, FakePackageManager, FakeSleeper, FakeTaskScheduler, type OpLog } from "./fakes.ts";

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
  if (options.installed) {
    files.seed(`${ROOT}\\service.json`, serializeServiceConfig(SERVICE_CONFIG));
    files.seed(`${ROOT}\\current.txt`, "20261203-101500\n");
    files.seed(`${ROOT}\\releases\\20261203-101500\\build-info.json`, JSON.stringify({ version: "20261203-101500", commit: null, builtAt: "2026-12-03T10:15:00Z" }));
    scheduler.state = "ready";
  }
  return { log, clock, scheduler, processes, probe, files, packages, sleeper };
}
