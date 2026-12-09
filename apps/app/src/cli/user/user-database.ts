import { existsSync } from "node:fs";
import { loadMigrations } from "../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../shared/infrastructure/sqlite/open-database.ts";
import { StorageError } from "../../shared/infrastructure/sqlite/storage-error.ts";

/** Migration thấp nhất mà CLI khôi phục hiểu (cột `must_change_password`, 0016). */
export const MIN_SCHEMA_VERSION = 16;

export type UserDatabaseErrorCode = "db_missing" | "db_corrupt" | "schema_outdated" | "schema_too_new";

/** Lỗi mở DB của CLI khôi phục; `detail` là các phần dòng `[user] FAIL <code> <detail…>`. */
export class UserDatabaseError extends Error {
  constructor(
    readonly code: UserDatabaseErrorCode,
    readonly detail: readonly string[] = [],
  ) {
    super(code);
    this.name = "UserDatabaseError";
  }
}

/**
 * Mở `app.db` có sẵn cho CLI khôi phục (060, D-6): không tạo file, không chạy migration, từ chối schema cũ hơn 0016 hoặc
 * mới hơn code. Mở bằng `openDatabase` (quick_check, `busy_timeout = 5000`); DB đã ở WAL từ app nên không ghi pragma ở đây.
 */
export function openUserDatabase(dbFile: string, opts: { latestMigration?: number } = {}): Database {
  if (!existsSync(dbFile)) throw new UserDatabaseError("db_missing");
  let db: Database;
  try {
    db = openDatabase(dbFile, { wal: false });
  } catch (e) {
    if (e instanceof StorageError && e.reason === "corrupt") throw new UserDatabaseError("db_corrupt");
    throw e;
  }
  try {
    const version = db.schemaVersion();
    const latest = opts.latestMigration ?? loadMigrations().length;
    if (version < MIN_SCHEMA_VERSION) throw new UserDatabaseError("schema_outdated", [`db=${version}`, `need=${MIN_SCHEMA_VERSION}`]);
    if (version > latest) throw new UserDatabaseError("schema_too_new", [`db=${version}`, `code=${latest}`]);
    return db;
  } catch (e) {
    try {
      db.close();
    } catch {
      // bỏ qua: đang báo lỗi gốc
    }
    throw e;
  }
}
