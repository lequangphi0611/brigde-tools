import type { Database } from "../../shared/infrastructure/sqlite/open-database.ts";
import { ExistingDatabaseError, openExistingDatabase } from "../../shared/infrastructure/sqlite/open-existing-database.ts";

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
 * mới hơn code. Phần dùng chung nằm ở `openExistingDatabase` (070 dời xuống `shared/`); hành vi không đổi.
 */
export function openUserDatabase(dbFile: string, opts: { latestMigration?: number } = {}): Database {
  try {
    return openExistingDatabase(dbFile, { minSchemaVersion: MIN_SCHEMA_VERSION, ...(opts.latestMigration !== undefined ? { latestMigration: opts.latestMigration } : {}) });
  } catch (e) {
    if (e instanceof ExistingDatabaseError) throw new UserDatabaseError(e.code, e.detail);
    throw e;
  }
}
