import { readFileSync } from "node:fs";
import path from "node:path";
import { dataDirSource, resolveDataDir, type DataDirSource } from "./shared/infrastructure/data-dir.ts";
import { loadAppConfig, readConfigGhHost, type AppConfig, type AppConfigError } from "./shared/infrastructure/app-config.ts";
import { acceptGhHost, GH_HOST_UNSET_HINT, ghHostFromEnv, resolveGhHost, type ResolvedGhHost } from "./shared/infrastructure/gh-host.ts";
import { SqliteSettingStore } from "./shared/infrastructure/sqlite/sqlite-setting-store.ts";
// Ngoại lệ ở tầng lắp ráp: kiểm đổi máy chủ (181) phải chạy trước composition root và cần biết translator còn dữ liệu không.
import { SqliteTrackingRepository } from "./tools/translator/contexts/tracking/infrastructure/sqlite-tracking-repository.ts";
import { acquireInstanceLock, type InstanceLockResult } from "./shared/infrastructure/instance-lock.ts";
import { systemClock, type Clock } from "./shared/ports/clock.port.ts";
import { openAppStorage, toStorageError } from "./shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "./shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "./shared/infrastructure/sqlite/storage-error.ts";

export type StartupError =
  | { readonly code: "gh_host_unset" }
  | { readonly code: "gh_host_changed" }
  | { readonly code: "data_dir_invalid"; readonly data: DataDirSource }
  | AppConfigError
  | { readonly code: "already_running" }
  | { readonly code: "instance_lock"; readonly lockCode: string };

/** Dòng lỗi khởi động. Dòng `FAIL` không chứa đường dẫn, owner, số project hay GH_HOST; đường dẫn ở dòng riêng. */
export function formatStartupError(error: StartupError): string[] {
  switch (error.code) {
    case "gh_host_unset":
      return ["[startup] FAIL gh_host_unset", `[startup] ${GH_HOST_UNSET_HINT}`];
    case "gh_host_changed":
      return [
        "[startup] FAIL gh_host_changed",
        '[startup] đặt lại máy chủ cũ; nếu máy chủ chỉ đổi tên, hoặc lần chạy đầu gõ nhầm tên, thì thêm khoá "ghHostRenamedFrom" (tên cũ hoặc tên đã gõ nhầm) vào config.json',
      ];
    case "data_dir_invalid":
      return [`[startup] FAIL data_dir_invalid data=${error.data}`];
    case "config_missing":
      return ["[startup] FAIL config_missing", `[startup] config=${error.path}`];
    case "config_invalid":
      return [`[startup] FAIL config_invalid field=${error.field}`];
    case "already_running":
      return ["[startup] FAIL already_running"];
    case "instance_lock":
      return [`[startup] FAIL instance_lock code=${error.lockCode}`];
  }
}

/** Hai dòng: mã + message (không chứa đường dẫn) rồi `db=` (để tự đọc, không gõ lại). */
export function formatStorageError(e: StorageError, dbPath: string): string[] {
  const mig = e.migration !== undefined ? ` migration=${e.migration}` : "";
  const sqlite = e.sqliteCode !== undefined ? ` sqlite=${e.sqliteCode}` : "";
  return [`[storage] FAIL ${e.reason}${mig}${sqlite}: ${e.message}`, `[storage] db=${dbPath}`];
}

export interface StartupOptions {
  env: Readonly<Record<string, string | undefined>>;
  platform: string;
  homedir: string;
  readFile?: (filePath: string) => string;
  openStorage?: (opts: { path: string }) => Database;
  clock?: Clock;
  /** Test tiêm; mặc định `acquireInstanceLock` thật (ADR-0015). */
  acquireLock?: (dataDir: string, clock: Clock) => InstanceLockResult;
}

export type HeldInstanceLock = Extract<InstanceLockResult, { ok: true }>;

export type StartupResult =
  | { readonly ok: true; readonly dataDir: string; readonly config: AppConfig; readonly storage: Database; readonly instanceLock: HeldInstanceLock; readonly ghHost: ResolvedGhHost }
  | { readonly ok: false; readonly lines: string[]; readonly exitCode: 1 | 2 };

/** Chuỗi kiểm khởi động nhánh thật (005c): dataDir → config (kèm máy chủ GitHub, 181) → khoá một instance (007a) → storage; dừng ở lỗi đầu tiên. Không có `GH_HOST` mà config không cho máy chủ thì lỗi là `gh_host_unset`. */
export function startup(options: StartupOptions): StartupResult {
  const { env, platform, homedir } = options;
  const userError = (error: StartupError): StartupResult => ({ ok: false, lines: formatStartupError(error), exitCode: 2 });

  const envHost = ghHostFromEnv(env["GH_HOST"]);
  const hostUnset = (): StartupResult => userError({ code: "gh_host_unset" });

  let dataDir: string;
  try {
    dataDir = resolveDataDir(env, platform, homedir);
  } catch {
    return envHost ? userError({ code: "data_dir_invalid", data: dataDirSource(env, platform) }) : hostUnset();
  }

  const readFile = options.readFile ?? ((p: string) => readFileSync(p, "utf8"));
  const loaded = loadAppConfig({ dataDir, readFile });
  if (!loaded.ok) return !envHost && readConfigGhHost(dataDir, readFile).kind === "absent" ? hostUnset() : userError(loaded.error);
  const ghHost = resolveGhHost(envHost, loaded.config.ghHost);
  if (!ghHost) return hostUnset();

  const lock = (options.acquireLock ?? acquireInstanceLock)(dataDir, options.clock ?? systemClock);
  if (!lock.ok) {
    const error: StartupError = lock.reason === "already_running" ? { code: "already_running" } : { code: "instance_lock", lockCode: lock.code };
    return { ok: false, lines: formatStartupError(error), exitCode: 1 };
  }

  const dbPath = path.join(dataDir, "app.db");
  try {
    const storage = (options.openStorage ?? openAppStorage)({ path: dbPath });
    try {
      // 181: trước khi đồng bộ project, chặn việc trộn dữ liệu của hai máy chủ.
      const renamedFrom = loaded.config.ghHostRenamedFrom;
      const accepted = acceptGhHost({
        settings: new SqliteSettingStore(storage),
        host: ghHost.host,
        ...(renamedFrom !== undefined ? { renamedFrom } : {}),
        // Board bỏ khỏi config.json chỉ đặt removed_at, issue còn nguyên; gỡ trên UI thì issue đã bị xoá.
        hasData: () => {
          const tracking = new SqliteTrackingRepository(storage);
          return tracking.listProjects().length > 0 || tracking.hasIssues();
        },
      });
      if (!accepted) {
        storage.close();
        lock.release();
        return userError({ code: "gh_host_changed" });
      }
    } catch (e) {
      storage.close();
      throw toStorageError(e);
    }
    return { ok: true, dataDir, config: loaded.config, storage, instanceLock: lock, ghHost };
  } catch (e) {
    lock.release();
    if (e instanceof StorageError) return { ok: false, lines: formatStorageError(e, dbPath), exitCode: 1 };
    throw e;
  }
}
