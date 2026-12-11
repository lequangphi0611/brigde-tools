import { existsSync } from "node:fs";
import { loadMigrations } from "./migrations.ts";
import { openDatabase, type Database } from "./open-database.ts";
import { StorageError } from "./storage-error.ts";

export type ExistingDatabaseErrorCode = "db_missing" | "db_corrupt" | "schema_outdated" | "schema_too_new";

/** Lỗi mở `app.db` có sẵn cho CLI; `detail` là các phần `db=<n>`, `need=<n>`, `code=<n>` (chỉ số). */
export class ExistingDatabaseError extends Error {
  constructor(
    readonly code: ExistingDatabaseErrorCode,
    readonly detail: readonly string[] = [],
  ) {
    super(code);
    this.name = "ExistingDatabaseError";
  }
}

export interface OpenExistingDatabaseOptions {
  /** Migration thấp nhất mà CLI hiểu. */
  readonly minSchemaVersion: number;
  /** Mặc định: số migration của code. */
  readonly latestMigration?: number;
  /** Mở chỉ đọc (070): SQLite từ chối mọi câu lệnh ghi. */
  readonly readOnly?: boolean;
}

/**
 * Mở `app.db` có sẵn cho CLI (060 D-6, 070 D-4): không tạo file, không chạy migration, từ chối schema cũ hơn
 * `minSchemaVersion` hoặc mới hơn code. Mở bằng `openDatabase` (quick_check, `busy_timeout = 5000`); DB đã ở WAL từ app nên
 * không ghi pragma ở đây. Lỗi mở khác (không phải hỏng) ném `StorageError` nguyên vẹn.
 */
export function openExistingDatabase(dbFile: string, opts: OpenExistingDatabaseOptions): Database {
  if (!existsSync(dbFile)) throw new ExistingDatabaseError("db_missing");
  let db: Database;
  try {
    db = openDatabase(dbFile, { wal: false, ...(opts.readOnly ? { readOnly: true } : {}) });
  } catch (e) {
    if (e instanceof StorageError && e.reason === "corrupt") throw new ExistingDatabaseError("db_corrupt");
    throw e;
  }
  try {
    const version = db.schemaVersion();
    const latest = opts.latestMigration ?? loadMigrations().length;
    if (version < opts.minSchemaVersion) throw new ExistingDatabaseError("schema_outdated", [`db=${version}`, `need=${opts.minSchemaVersion}`]);
    if (version > latest) throw new ExistingDatabaseError("schema_too_new", [`db=${version}`, `code=${latest}`]);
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
