import { parseMigrationFileNames } from "../../../shared/infrastructure/sqlite/migration-file-names.ts";

/** Số migration lớn nhất trong thư mục `migrations` của một release (tên file); không có file `.sql` hoặc tên sai mẫu/không liên tục → null. */
export function maxMigrationInDir(fileNames: readonly string[]): number | null {
  try {
    const parsed = parseMigrationFileNames(fileNames);
    return parsed.length === 0 ? null : parsed[parsed.length - 1]!.number;
  } catch {
    return null;
  }
}
