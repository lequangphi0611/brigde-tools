/**
 * Luật thuần của Bản sao định kỳ (`PeriodicBackup`, 156, ADR-0062): tên file, đến hạn, file cần xoá, chỗ trống cần có.
 * Mọi thứ suy từ **tên file** (giờ UTC), không lưu gì trong DB. Tiền tố `auto-` khác `app-` của bản sao lúc deploy.
 */
const BACKUP_NAME = /^auto-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.db$/;
const TEMP_NAME = /^auto-.*\.db\.tmp(-journal)?$/;
const KEEP_NEWEST = 7;
const KEEP_WEEKS = 4;
const DAY_MS = 86_400_000;
export const FREE_SPACE_MARGIN_BYTES = 500 * 1024 * 1024;

/** `auto-<YYYYMMDD-HHmmss>.db` theo giờ UTC. */
export function periodicBackupFileName(nowIso: string): string {
  const iso = new Date(nowIso).toISOString();
  return `auto-${iso.slice(0, 10).replaceAll("-", "")}-${iso.slice(11, 19).replaceAll(":", "")}.db`;
}

export function isPeriodicBackupFile(name: string): boolean {
  return BACKUP_NAME.test(name);
}

/** File tạm (và journal của nó) còn sót khi app bị tắt giữa lúc sao lưu. */
export function isLeftoverTempFile(name: string): boolean {
  return TEMP_NAME.test(name);
}

/** Đến hạn ⇔ chưa có bản định kỳ nào mang ngày UTC hiện tại. */
export function isBackupDue(names: readonly string[], nowIso: string): boolean {
  const today = periodicBackupFileName(nowIso).slice(0, "auto-YYYYMMDD".length);
  return !names.some((n) => isPeriodicBackupFile(n) && n.startsWith(today));
}

/** Giờ ISO UTC của bản định kỳ mới nhất; chưa có bản nào thì null. */
export function newestBackupAt(names: readonly string[]): string | null {
  const newest = names.filter(isPeriodicBackupFile).sort().at(-1);
  if (newest === undefined) return null;
  const [, y, mo, d, h, mi, s] = BACKUP_NAME.exec(newest)!;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.000Z`;
}

/** Số thứ tự tuần thứ Hai đến Chủ nhật (UTC) của một bản; ngày 0 của epoch là thứ Năm nên cộng 3. */
function weekOf(name: string): number {
  const [, y, mo, d] = BACKUP_NAME.exec(name)!;
  return Math.floor((Date.UTC(Number(y), Number(mo) - 1, Number(d)) / DAY_MS + 3) / 7);
}

/**
 * File định kỳ cần xoá: giữ 7 bản mới nhất, bản mới nhất của mỗi tuần trong 4 tuần gần nhất **có bản** (tính theo các file đang có,
 * không theo tuổi) và bản vừa tạo (đồng hồ từng chạy sai có thể để lại file mang ngày tương lai). File khác không đụng.
 */
export function filesToDelete(names: readonly string[], justCreated: string): string[] {
  const files = names.filter(isPeriodicBackupFile).sort().reverse();
  const kept = new Set([justCreated, ...files.slice(0, KEEP_NEWEST)]);
  const weeks = new Set<number>();
  for (const name of files) {
    const week = weekOf(name);
    if (weeks.has(week)) continue;
    weeks.add(week);
    kept.add(name);
    if (weeks.size === KEEP_WEEKS) break;
  }
  return files.filter((n) => !kept.has(n));
}

/** Cần trống ít nhất cỡ `app.db` + `app.db-wal` + 500 MiB (D-6): hết chỗ thì chính app không ghi được DB. */
export function requiredFreeBytes(dbBytes: number, walBytes: number): number {
  return dbBytes + walBytes + FREE_SPACE_MARGIN_BYTES;
}
