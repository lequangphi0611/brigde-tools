import path from "node:path";
import { buildDeps, type Deps } from "./composition-root.ts";
import type { LifecycleDeps } from "./lifecycle.ts";
import type { startup as startupFn } from "./startup.ts";
import type { FileLineLog, FileLineLogOptions } from "./shared/infrastructure/logging/file-line-log.ts";
import { createTeeLog } from "./shared/infrastructure/logging/tee-log.ts";
import { formatStorageError } from "./startup.ts";
import { StorageError } from "./shared/infrastructure/sqlite/storage-error.ts";
import { CONFIG_FILE_NAME } from "./shared/infrastructure/app-config.ts";
import type { Clock } from "./shared/ports/clock.port.ts";
import type { BuildInfo } from "./shared/infrastructure/build-info.ts";
import { authLine } from "./server/identity/auth-line.ts";

export interface WireMainOptions {
  readonly mode: string | undefined;
  readonly port: number;
  readonly startup: () => ReturnType<typeof startupFn>;
  readonly createFileLog: (options: FileLineLogOptions) => FileLineLog;
  readonly clock: Clock;
  /** Thông tin bản dựng (020a), đọc một lần lúc khởi động. */
  readonly buildInfo: BuildInfo;
  readonly out: (line: string) => void;
  readonly buildDeps?: typeof buildDeps;
}

export type WireMainResult =
  | { readonly ok: true; readonly deps: Deps; readonly lifecycleDeps: LifecycleDeps; readonly log: (line: string) => void }
  | { readonly ok: false; readonly lines: readonly string[]; readonly exitCode: number };

/**
 * Lắp phần phụ thuộc của `main.ts` (hàm thuần, test được). Fake: không startup, không file log, không kiểm môi trường khi
 * khởi động. Nhánh thật: startup ok → log đi cả stdout lẫn `<dataDir>/logs/app.log`, kiểm môi trường một lần khi khởi động
 * (009, AC-25…AC-29), dòng `[startup] version=` đầu tiên (020a). Startup FAIL: không tạo file log.
 */
export function wireMain(options: WireMainOptions): WireMainResult {
  const build = options.buildDeps ?? buildDeps;
  if (options.mode === "fake") {
    const deps = build("fake");
    const { environmentChecks: _checks, checkEnvironment: _check, ...rest } = deps;
    return { ok: true, deps, lifecycleDeps: rest, log: options.out };
  }
  const started = options.startup();
  if (!started.ok) return { ok: false, lines: started.lines, exitCode: started.exitCode };
  const fileLog = options.createFileLog({ dir: path.join(started.dataDir, "logs"), clock: options.clock });
  const log = createTeeLog({ out: options.out, file: fileLog });
  // 020a: dòng đầu sau khi mở file log (tức sau khi lấy khoá instance); startup FAIL thì không tới đây.
  log(`[startup] version=${options.buildInfo.version} commit=${options.buildInfo.commit?.slice(0, 7) ?? "none"}`);
  let deps: Deps;
  try {
    deps = build(options.mode, { config: started.config, storage: started.storage, port: options.port, log, logFile: fileLog.filePath, configFile: path.join(started.dataDir, CONFIG_FILE_NAME), buildInfo: options.buildInfo });
  } catch (e) {
    // Lỗi lưu trữ khi lắp nhánh thật (vd. `SyncConfiguredProjects` ghi DB lúc khởi động, 013a): cùng dạng dòng với lỗi mở DB; nhả khoá + đóng DB.
    try {
      started.storage.close();
    } catch {
      /* đang thoát vì lỗi khác */
    }
    started.instanceLock.release();
    if (e instanceof StorageError) return { ok: false, lines: formatStorageError(e, path.join(started.dataDir, "app.db")), exitCode: 1 };
    throw e;
  }
  // 029 D-12: trạng thái xác thực khi khởi động (sau dòng `[projects] SYNC` của lúc lắp).
  log(authLine.state(deps.identity.authState.accountCount(), options.port));
  const { environmentChecks: _checks, checkEnvironment, ...rest } = deps;
  return { ok: true, deps, lifecycleDeps: { ...rest, checkEnvironment, instanceLock: started.instanceLock }, log };
}
