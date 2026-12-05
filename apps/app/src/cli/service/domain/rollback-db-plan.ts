export type RollbackDbPlan = "keep" | "restore" | "backup_missing";

/**
 * AC-17/AC-18: rollback chỉ khôi phục DB khi `user_version` của DB hiện tại > số migration lớn nhất của bản đích.
 * `dbVersion` null = không có app.db → keep. `backup` = bản sao dùng được (null khi deploy.json không có hoặc file không còn);
 * bản sao có schemaVersion > maxMigration của bản đích cũng không dùng được → backup_missing.
 */
export function rollbackDbPlan(dbVersion: number | null, targetMaxMigration: number, backup: { readonly schemaVersion: number } | null): RollbackDbPlan {
  if (dbVersion === null || dbVersion <= targetMaxMigration) return "keep";
  if (backup === null || backup.schemaVersion > targetMaxMigration) return "backup_missing";
  return "restore";
}
