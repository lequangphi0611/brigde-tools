import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import type { Clock } from "../ports/clock.port.ts";
import { sqliteErrorInfo } from "./sqlite/storage-error.ts";

export type InstanceLockResult =
  | { readonly ok: true; release(): void }
  | { readonly ok: false; readonly reason: "already_running" }
  | { readonly ok: false; readonly reason: "lock_failed"; readonly code: string };

const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;

const PRIMARY_NAMES: Readonly<Record<number, string>> = {
  1: "SQLITE_ERROR",
  2: "SQLITE_INTERNAL",
  3: "SQLITE_PERM",
  7: "SQLITE_NOMEM",
  8: "SQLITE_READONLY",
  10: "SQLITE_IOERR",
  11: "SQLITE_CORRUPT",
  13: "SQLITE_FULL",
  14: "SQLITE_CANTOPEN",
  26: "SQLITE_NOTADB",
};

/** Mã an toàn để in (không message, không đường dẫn). */
function safeCode(e: unknown): string {
  const { sqliteCode } = sqliteErrorInfo(e);
  if (sqliteCode !== undefined) return PRIMARY_NAMES[sqliteCode & 0xff] ?? `SQLITE_${sqliteCode & 0xff}`;
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? code : "unknown";
}

/**
 * Khoá một instance theo dataDir (ADR-0015): khoá độc quyền SQLite trên `<dataDir>/instance.lock`, giữ tới `release()`
 * hoặc tới khi process chết (OS nhả). Không xoá file. `fileName` mặc định `instance.lock` (020b dùng thêm `deploy.lock`, ADR-0027).
 */
export function acquireInstanceLock(dataDir: string, clock: Clock, fileName = "instance.lock"): InstanceLockResult {
  let db: DatabaseSync | undefined;
  const closeQuietly = () => {
    try {
      db?.close();
    } catch {
      // bỏ qua
    }
    db = undefined;
  };
  try {
    db = new DatabaseSync(path.join(dataDir, fileName));
    db.exec("PRAGMA busy_timeout = 0");
    db.exec("PRAGMA locking_mode = EXCLUSIVE");
    db.exec("BEGIN EXCLUSIVE");
    db.exec("CREATE TABLE IF NOT EXISTS instance_lock (id INTEGER PRIMARY KEY CHECK (id = 1), started_at TEXT NOT NULL)");
    db.prepare("INSERT INTO instance_lock (id, started_at) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET started_at = excluded.started_at").run(
      clock.now().toISOString(),
    );
    db.exec("COMMIT");
  } catch (e) {
    const { sqliteCode } = sqliteErrorInfo(e);
    const primary = sqliteCode === undefined ? undefined : sqliteCode & 0xff;
    const busy = primary === SQLITE_BUSY || primary === SQLITE_LOCKED;
    const code = safeCode(e);
    closeQuietly();
    return busy ? { ok: false, reason: "already_running" } : { ok: false, reason: "lock_failed", code };
  }
  const held = db;
  return {
    ok: true,
    release() {
      if (db === undefined) return;
      db = undefined;
      try {
        held.close();
      } catch {
        // đã đóng
      }
    },
  };
}
