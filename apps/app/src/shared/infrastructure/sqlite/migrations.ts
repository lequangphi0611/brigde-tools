import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCorruptionCode, type Database } from "./open-database.ts";
import { assertContiguous, parseMigrationFileNames } from "./migration-file-names.ts";
import { StorageError, sqliteErrorInfo } from "./storage-error.ts";

export { parseMigrationFileNames };

export interface Migration {
  readonly number: number;
  readonly name: string;
  readonly sql: string;
}

export const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

export function loadMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
  const files = parseMigrationFileNames(readdirSync(dir));
  return files.map(({ number, fileName }) => ({
    number,
    name: fileName.replace(/\.sql$/, ""),
    sql: readFileSync(path.join(dir, fileName), "utf8"),
  }));
}

/** DB có phiên bản schema lớn hơn migration cao nhất app biết → `schema_too_new` (không sửa gì). */
export function assertSchemaNotTooNew(db: Database, latest: number): void {
  const current = db.schemaVersion();
  if (current > latest) {
    throw new StorageError("schema_too_new", `DB ở phiên bản schema ${current}, app chỉ biết tới ${latest}`);
  }
}

/**
 * Áp dụng các migration chưa chạy theo `PRAGMA user_version`. Mỗi migration một transaction.
 * Trả danh sách số migration vừa áp dụng.
 */
export function runMigrations(db: Database, migrations: readonly Migration[]): number[] {
  const sorted = [...migrations].sort((a, b) => a.number - b.number);
  assertContiguous(sorted.map((m) => m.number));

  const current = db.schemaVersion();
  assertSchemaNotTooNew(db, sorted.length);

  const applied: number[] = [];
  for (const migration of sorted) {
    if (migration.number <= current) continue;
    try {
      db.transaction(() => {
        db.raw.exec(migration.sql);
        db.raw.exec(`PRAGMA user_version = ${migration.number}`);
      });
    } catch (e) {
      const info = sqliteErrorInfo(e);
      if (isCorruptionCode(info.sqliteCode)) {
        throw new StorageError("corrupt", "File DB hỏng hoặc không phải SQLite", { migration: migration.number, ...info });
      }
      throw new StorageError("migration_failed", `Migration ${migration.number} (${migration.name}) lỗi`, {
        migration: migration.number,
        ...info,
      });
    }
    applied.push(migration.number);
  }
  return applied;
}

/** Nạp thư mục migrations rồi chạy. */
export function migrate(db: Database, dir: string = MIGRATIONS_DIR): number[] {
  return runMigrations(db, loadMigrations(dir));
}
