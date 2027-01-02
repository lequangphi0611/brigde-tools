import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DatabaseBackupError, type DatabaseBackup, type DatabaseConsolidation } from "../../ports/database-backup.port.ts";
import { isCorruptionCode } from "./open-database.ts";
import { sqliteErrorInfo } from "./storage-error.ts";

/** Chờ khoá của chương trình khác trước khi báo `busy` (156, D-7). Việc chép đồng bộ nên không chờ lâu hơn. */
const BUSY_TIMEOUT_MS = 1000;
const SQLITE_BUSY = 5;
const SQLITE_LOCKED = 6;

/** `busy` / `corrupt` theo mã SQLite; còn lại dùng `fallback` của bước đang làm (156, D-7). */
function classified(e: unknown, fallback: "open_failed" | "write_failed"): DatabaseBackupError {
  if (e instanceof DatabaseBackupError) return e;
  const code = sqliteErrorInfo(e).sqliteCode;
  if (isCorruptionCode(code)) return new DatabaseBackupError("corrupt");
  const primary = code === undefined ? undefined : code & 0xff;
  return new DatabaseBackupError(primary === SQLITE_BUSY || primary === SQLITE_LOCKED ? "busy" : fallback);
}

/** Đẩy bản sao xuống đĩa trước khi kiểm và đổi tên. Windows cần quyền ghi để fsync nên mở "r+". */
function flushToDisk(file: string): void {
  const fd = fs.openSync(file, "r+");
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function userVersion(db: DatabaseSync): number {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  return row.user_version;
}

function quickCheckOk(db: DatabaseSync): boolean {
  const row = db.prepare("PRAGMA quick_check").get() as { quick_check?: string } | undefined;
  return row?.quick_check === "ok";
}

/**
 * Sao lưu/khôi phục `app.db` bằng `node:sqlite` (ADR-0027). `VACUUM INTO` gộp WAL vào một file nhất quán; khôi phục xoá
 * `-wal`/`-shm` rồi thay file (để lại `-wal` cũ cạnh file khôi phục làm SQLite áp WAL lạ lên DB). `restore` chỉ gọi khi app đã
 * dừng; `snapshot` còn được bản sao định kỳ gọi khi app đang mở DB (156, ADR-0062).
 */
export class SqliteDatabaseBackup implements DatabaseBackup, DatabaseConsolidation {
  schemaVersion(dbFile: string): number | null {
    if (!fs.existsSync(dbFile)) return null;
    let db: DatabaseSync | undefined;
    try {
      db = new DatabaseSync(dbFile, { readOnly: true });
      return userVersion(db);
    } catch {
      throw new DatabaseBackupError("corrupt");
    } finally {
      db?.close();
    }
  }

  snapshot(dbFile: string, backupFile: string): { readonly schemaVersion: number } {
    if (fs.existsSync(backupFile)) throw new DatabaseBackupError("backup_exists");
    let source: DatabaseSync | undefined;
    try {
      try {
        source = new DatabaseSync(dbFile);
        source.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
        if (!quickCheckOk(source)) throw new DatabaseBackupError("corrupt");
      } catch (e) {
        throw classified(e, "open_failed");
      }
      try {
        source.prepare("VACUUM INTO ?").run(backupFile);
        flushToDisk(backupFile);
      } catch (e) {
        removeQuietly(backupFile);
        throw classified(e, "write_failed");
      }
    } finally {
      source?.close();
    }
    let copy: DatabaseSync | undefined;
    try {
      copy = new DatabaseSync(backupFile, { readOnly: true });
      if (!quickCheckOk(copy)) throw new Error("bad_copy");
      return { schemaVersion: userVersion(copy) };
    } catch {
      copy?.close();
      copy = undefined;
      removeQuietly(backupFile);
      throw new DatabaseBackupError("write_failed");
    } finally {
      copy?.close();
    }
  }

  consolidate(dbFile: string): void {
    // `DatabaseSync` tạo file mới khi không có.
    if (!fs.existsSync(dbFile)) throw new DatabaseBackupError("missing");
    let db: DatabaseSync | undefined;
    try {
      try {
        // Kiểm bằng kết nối chỉ đọc: kết nối ghi tự gộp WAL lúc đóng, kể cả khi DB hỏng.
        db = new DatabaseSync(dbFile, { readOnly: true });
        db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
        if (!quickCheckOk(db)) throw new DatabaseBackupError("corrupt");
        db.close();
        db = undefined;
        db = new DatabaseSync(dbFile);
        db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
      } catch (e) {
        throw classified(e, "open_failed");
      }
      try {
        const row = db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get() as { busy: number };
        if (row.busy !== 0) throw new DatabaseBackupError("busy");
      } catch (e) {
        throw classified(e, "write_failed");
      }
    } finally {
      db?.close();
    }
    if ((fs.statSync(`${dbFile}-wal`, { throwIfNoEntry: false })?.size ?? 0) > 0) throw new DatabaseBackupError("busy");
  }

  restore(backupFile: string, dbFile: string): void {
    if (!fs.existsSync(backupFile)) throw new DatabaseBackupError("backup_missing");
    const temp = path.join(path.dirname(dbFile), `${path.basename(dbFile)}.restore-tmp`);
    try {
      fs.copyFileSync(backupFile, temp);
      fs.rmSync(`${dbFile}-wal`, { force: true });
      fs.rmSync(`${dbFile}-shm`, { force: true });
      fs.renameSync(temp, dbFile);
    } catch {
      removeQuietly(temp);
      throw new DatabaseBackupError("write_failed");
    }
  }
}

function removeQuietly(file: string): void {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // bỏ qua
  }
}
