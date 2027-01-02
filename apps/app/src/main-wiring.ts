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
import { bindAddressOf, LOOPBACK_MODE } from "./shared/infrastructure/network-mode.ts";
import { listeningLine, networkLine } from "./shared/infrastructure/network-line.ts";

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
  | {
      readonly ok: true;
      readonly deps: Deps;
      readonly lifecycleDeps: LifecycleDeps;
      readonly log: (line: string) => void;
      /** Địa chỉ bind (032, D-2); app fake luôn `127.0.0.1` (D-3). */
      readonly bind: string;
      /** Hai dòng in khi server đã bind xong: `[startup] network=…` rồi `listening on …` (D-6). Không chứa tên host/IP. */
      readonly listenLines: readonly string[];
    }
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
    // D-3: app fake không đọc cấu hình mạng và không bao giờ bind ngoài loopback (harness chỉ đổi allowlist + địa chỉ chia sẻ).
    const bind = bindAddressOf(LOOPBACK_MODE);
    return { ok: true, deps, lifecycleDeps: rest, log: options.out, bind, listenLines: [networkLine(LOOPBACK_MODE, options.port), listeningLine(bind, options.port, options.mode)] };
  }
  const started = options.startup();
  if (!started.ok) return { ok: false, lines: started.lines, exitCode: started.exitCode };
  const fileLog = options.createFileLog({ dir: path.join(started.dataDir, "logs"), clock: options.clock });
  const log = createTeeLog({ out: options.out, file: fileLog });
  // 020a: dòng đầu sau khi mở file log (tức sau khi lấy khoá instance); startup FAIL thì không tới đây.
  log(`[startup] version=${options.buildInfo.version} commit=${options.buildInfo.commit?.slice(0, 7) ?? "none"}`);
  // 181: chỉ in nguồn, không in tên máy chủ.
  log(`[startup] gh_host=${started.ghHost.source}`);
  if (started.ghHost.mismatch) log("[startup] WARN gh_host_mismatch");
  let deps: Deps;
  try {
    deps = build(options.mode, { config: started.config, storage: started.storage, dataDir: started.dataDir, ghHost: started.ghHost.host, port: options.port, log, logFile: fileLog.filePath, configFile: path.join(started.dataDir, CONFIG_FILE_NAME), buildInfo: options.buildInfo });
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
  const network = deps.networkMode();
  const bind = bindAddressOf(network);
  return {
    ok: true,
    deps,
    lifecycleDeps: { ...rest, checkEnvironment, instanceLock: started.instanceLock },
    log,
    bind,
    listenLines: [networkLine(network, options.port), listeningLine(bind, options.port, options.mode)],
  };
}
