import type { Clock } from "../../shared/ports/clock.port.ts";
import type { AppProbe } from "./app-probe.port.ts";
import type { AppProcesses } from "./app-processes.port.ts";
import type { DirLock, DirLockHandle } from "./dir-lock.port.ts";
import { WINDOWS_PLATFORM, type ServicePlatform } from "./domain/service-platform.ts";
import type { ServiceConfig } from "./domain/service-config.ts";
import type { InstallFiles } from "./install-files.port.ts";
import type { Sleeper } from "./sleeper.port.ts";
import { stopApp } from "./stop-service.ts";
import { TaskSchedulerError, type TaskScheduler } from "./task-scheduler.port.ts";
import { START_TIMEOUT_MS, STOP_TIMEOUT_MS, waitForProbe } from "./wait-for-app.ts";

/**
 * Thủ tục đổi bản dùng chung cho `deploy` và `rollback` (020b, ADR-0027): dừng hẳn, giữ khoá dataDir, đổi `current.txt` +
 * `launcher.mjs`, chạy và kiểm phiên bản. Không in dòng nào: người gọi in STEP/FAIL.
 */
export interface SwitchDeps {
  readonly scheduler: TaskScheduler;
  readonly processes: AppProcesses;
  readonly probe: AppProbe;
  readonly files: InstallFiles;
  readonly clock: Clock;
  readonly sleeper: Sleeper;
  readonly dirLock: DirLock;
  /** (182) Nền tảng của bản cài; mặc định Windows. */
  readonly platform?: ServicePlatform | undefined;
}

type ServiceRef = Pick<ServiceConfig, "port" | "taskName">;

export const DATA_LOCK_TIMEOUT_MS = 10_000;
const POLL_MS = 500;

/** `stopApp` (020a) rồi chờ `AppProcesses.find` rỗng tối đa 15 giây. false = quá hạn. */
export async function stopAndWait(deps: SwitchDeps, installRoot: string, config: ServiceRef): Promise<boolean> {
  const task = await deps.scheduler.query(config.taskName);
  const outcome = await stopApp(deps, installRoot, config, task.state === "running");
  if (outcome === "timeout") return false;
  const deadline = deps.clock.now().getTime() + STOP_TIMEOUT_MS;
  for (;;) {
    if ((await deps.processes.find(installRoot)).length === 0) return true;
    if (deps.clock.now().getTime() >= deadline) return false;
    await deps.sleeper.sleep(POLL_MS);
  }
}

/** Giữ khoá `fileName` trong `dir`, thử lại tới `DATA_LOCK_TIMEOUT_MS`. "busy" = quá hạn. */
export async function acquireWithRetry(deps: Pick<SwitchDeps, "dirLock" | "clock" | "sleeper">, dir: string, fileName: string): Promise<DirLockHandle | "busy"> {
  const deadline = deps.clock.now().getTime() + DATA_LOCK_TIMEOUT_MS;
  for (;;) {
    const got = deps.dirLock.acquire(dir, fileName);
    if (got !== "busy") return got;
    if (deps.clock.now().getTime() >= deadline) return "busy";
    await deps.sleeper.sleep(POLL_MS);
  }
}

/** Ghi `current.txt` (không xuống dòng) rồi `launcher.mjs` = launcher của release `id`. Đọc launcher trước để lỗi đọc không để lại trạng thái nửa vời. */
export function activateRelease({ files, platform = WINDOWS_PLATFORM }: Pick<SwitchDeps, "files" | "platform">, installRoot: string, id: string): void {
  const { paths } = platform;
  const launcher = files.readText(paths.releaseLauncher(installRoot, id));
  files.writeText(paths.currentTxt(installRoot), id);
  files.writeText(paths.launcher(installRoot), launcher);
}

export type StartOutcome = { readonly ok: true } | { readonly ok: false; readonly step: "start" | "health_check"; readonly detail: string };

/**
 * `TaskScheduler.run` → chờ app 60 giây → `build.version` = `expected`. `onStep` được gọi ngay trước mỗi bước
 * (`start`, `health_check`) để người gọi in STEP (thêm tiền tố `revert_` khi cần).
 */
export async function startAndVerify(deps: SwitchDeps, config: ServiceRef, expected: string, onStep: (step: "start" | "health_check") => void): Promise<StartOutcome> {
  onStep("start");
  try {
    await deps.scheduler.run(config.taskName);
  } catch (e) {
    return { ok: false, step: "start", detail: `code=${e instanceof TaskSchedulerError ? e.code : "unknown"}` };
  }
  const up = await waitForProbe(deps, config.port, (r) => r === "app", START_TIMEOUT_MS);
  if (!up) return { ok: false, step: "start", detail: "reason=start_timeout" };
  onStep("health_check");
  const version = await deps.probe.buildVersion(config.port);
  if (version !== expected) return { ok: false, step: "health_check", detail: "reason=version_mismatch" };
  return { ok: true };
}

/** Chạy lại bản đang nằm trong `current.txt` (không đổi gì) và chờ app. true = app lên. */
export async function rerunApp(deps: SwitchDeps, config: ServiceRef): Promise<boolean> {
  try {
    await deps.scheduler.run(config.taskName);
  } catch {
    return false;
  }
  return waitForProbe(deps, config.port, (r) => r === "app", START_TIMEOUT_MS);
}
