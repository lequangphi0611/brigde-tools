import path from "node:path";
import type { AccountSummary, ListAccounts } from "../../contexts/identity-access/application/list-accounts.ts";
import type { ResetPassword } from "../../contexts/identity-access/application/reset-password.ts";
import { parseUsername } from "../../contexts/identity-access/domain/username.ts";
import { resolveDataDir } from "../../shared/infrastructure/data-dir.ts";
import { isCorruptionCode } from "../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError, sqliteErrorInfo } from "../../shared/infrastructure/sqlite/storage-error.ts";
import type { Confirm } from "../service/confirm.port.ts";
import { DEFAULT_PORT, parseServiceConfig } from "../service/domain/service-config.ts";
import { USAGE_LINES } from "../service/run-service.ts";
import type { ServiceResult } from "../service/service-result.ts";
import { UserDatabaseError } from "./user-database.ts";
import { formatUserLine, RESET_HINT_LINE, temporaryPasswordLine, userAccountRow, userDbLine } from "./user-line.ts";

/** Use case đã lắp trên một DB đang mở; `close` đóng DB. */
export interface UserRecovery {
  readonly listAccounts: ListAccounts;
  readonly resetPassword: ResetPassword;
  close(): void;
}

export interface RunUserDeps {
  readonly installRoot: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly platform: string;
  readonly homedir: string;
  readonly tzOffsetMinutes: number;
  /** Đọc file văn bản; `null` khi không có (dùng cho `service.json`). */
  readonly readTextOrNull: (file: string) => string | null;
  /** Mở DB và lắp use case; ném `UserDatabaseError` hoặc lỗi lưu trữ. */
  readonly open: (dbFile: string) => UserRecovery;
  readonly confirm: Confirm;
  /** In một dòng ra stdout ngay (câu hỏi xác nhận xen giữa các dòng). */
  readonly out: (line: string) => void;
}

type Parsed = { readonly kind: "list" } | { readonly kind: "reset"; readonly username: string; readonly yes: boolean };

/** `args` là phần sau `user`. `null` = sai cú pháp. */
function parseArgs(args: readonly string[]): Parsed | null {
  const [sub, ...rest] = args;
  if (sub === "list") return rest.length === 0 ? { kind: "list" } : null;
  if (sub === "reset-password") {
    let username: string | undefined;
    let yes = false;
    for (const arg of rest) {
      if (arg === "--yes") {
        if (yes) return null;
        yes = true;
      } else if (arg.startsWith("--") || arg === "" || username !== undefined) return null;
      else username = arg;
    }
    return username === undefined ? null : { kind: "reset", username, yes };
  }
  return null;
}

const done = (exitCode: 0 | 1 | 2): ServiceResult => ({ lines: [], exitCode });

/**
 * Lệnh `service user …` (060, D-6): `list` và `reset-password <username> [--yes]`. Thuần theo `deps`; mọi dòng in qua `deps.out`.
 * Mật khẩu tạm chỉ đi qua `out` (stdout), không ở đâu khác.
 */
export async function runUser(args: readonly string[], deps: RunUserDeps): Promise<ServiceResult> {
  const { out } = deps;
  const parsed = parseArgs(args);
  if (!parsed) {
    for (const line of USAGE_LINES) out(line);
    out(formatUserLine("FAIL", "usage"));
    return done(2);
  }

  const pathApi = deps.platform === "win32" ? path.win32 : path.posix;
  const config = parseServiceConfig(deps.readTextOrNull(pathApi.join(deps.installRoot, "service.json")));
  let dataDir: string;
  try {
    dataDir = resolveDataDir({ ...deps.env, ...(config?.env ?? {}) }, deps.platform, deps.homedir);
  } catch {
    out(formatUserLine("FAIL", "config_invalid", "field=APP_DATA_DIR"));
    return done(2);
  }
  const dbFile = pathApi.join(dataDir, "app.db");
  out(userDbLine(dbFile));

  let recovery: UserRecovery | undefined;
  try {
    recovery = deps.open(dbFile);
    return parsed.kind === "list" ? runList(recovery, deps, config?.port ?? DEFAULT_PORT) : await runReset(recovery, deps, parsed.username, parsed.yes);
  } catch (e) {
    if (e instanceof UserDatabaseError) {
      out(formatUserLine("FAIL", e.code, ...e.detail));
      return done(2);
    }
    // SQLITE_BUSY có thể bị `openDatabase` bọc trong StorageError: ưu tiên `sqliteCode` của nó (như classifyStorageFailure).
    const sqliteCode = e instanceof StorageError ? e.sqliteCode : sqliteErrorInfo(e).sqliteCode;
    if (e instanceof StorageError && e.reason === "corrupt") {
      out(formatUserLine("FAIL", "db_corrupt"));
      return done(2);
    }
    if (sqliteCode !== undefined && (sqliteCode & 0xff) === 5 /* SQLITE_BUSY */) {
      out(formatUserLine("FAIL", "db_busy"));
      return done(1);
    }
    if (isCorruptionCode(sqliteCode)) {
      out(formatUserLine("FAIL", "db_corrupt"));
      return done(2);
    }
    out(formatUserLine("FAIL", "user", "unexpected"));
    return done(1);
  } finally {
    try {
      recovery?.close();
    } catch {
      // bỏ qua: đã có kết quả
    }
  }
}

function runList(recovery: UserRecovery, deps: RunUserDeps, port: number): ServiceResult {
  const accounts = recovery.listAccounts.list();
  deps.out(formatUserLine("OK", "list", `accounts=${accounts.length}`));
  for (const a of accounts) deps.out(userAccountRow(a, deps.tzOffsetMinutes));
  if (accounts.length === 0) deps.out(formatUserLine("INFO", "setup_required", `url=http://localhost:${port}/setup`));
  return done(0);
}

async function runReset(recovery: UserRecovery, deps: RunUserDeps, typed: string, yes: boolean): Promise<ServiceResult> {
  const { out } = deps;
  const name = parseUsername(typed);
  const target: AccountSummary | undefined = name.ok ? recovery.listAccounts.list().find((a) => a.username.toLowerCase() === name.usernameKey) : undefined;
  if (!target) {
    out(formatUserLine("FAIL", "user_not_found"));
    return done(2);
  }
  if (!yes) {
    const ok = await deps.confirm.ask(`Đặt lại mật khẩu của ${target.username} (${target.role})? Mọi phiên đăng nhập của tài khoản này sẽ bị đăng xuất. [y/N] `);
    if (!ok) {
      out(formatUserLine("CANCEL"));
      return done(1);
    }
  }
  const result = await recovery.resetPassword.reset(target.username);
  if (!result.ok) {
    out(formatUserLine("FAIL", "user_not_found"));
    return done(2);
  }
  out(formatUserLine("OK", "reset-password", `user=${result.userId}`, `username=${result.username}`, `revoked=${result.revoked}`));
  out(temporaryPasswordLine(result.temporaryPassword));
  out(RESET_HINT_LINE);
  return done(0);
}
