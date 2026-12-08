import type { SyncResult } from "./sync-configured-projects.ts";

/** Dòng log đồng bộ cấu hình project khi khởi động (013a). Chỉ số đếm: không owner, số project, title. */
export function formatProjectsSyncLine(r: SyncResult): string {
  return `[projects] SYNC active=${r.active} added=${r.added} updated=${r.updated} removed=${r.removed}`;
}
