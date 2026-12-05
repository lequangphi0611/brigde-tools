import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DatabaseBackupError, type DatabaseBackup } from "../database-backup.port.ts";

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
 * `-wal`/`-shm` rồi thay file (để lại `-wal` cũ cạnh file khôi phục làm SQLite áp WAL lạ lên DB). Chỉ gọi khi app đã dừng.
 */
export class SqliteDatabaseBackup implements DatabaseBackup {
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
        if (!quickCheckOk(source)) throw new DatabaseBackupError("corrupt");
      } catch (e) {
        throw e instanceof DatabaseBackupError ? e : new DatabaseBackupError("corrupt");
      }
      try {
        source.prepare("VACUUM INTO ?").run(backupFile);
      } catch {
        removeQuietly(backupFile);
        throw new DatabaseBackupError("write_failed");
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
