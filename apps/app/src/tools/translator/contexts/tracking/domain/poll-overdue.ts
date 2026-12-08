/** Hệ số: poll trễ khi quá `3 × pollIntervalMin` phút kể từ chu kỳ xong cuối (009 AC-16). */
const OVERDUE_FACTOR = 3;

/**
 * Poll "đang trễ"? `false` khi chưa poll lần nào. Đúng bằng ngưỡng thì chưa trễ.
 * Thời gian nhận qua tham số (ISO UTC), không đọc đồng hồ.
 */
export function pollOverdue(lastFinishedAt: string | null, pollIntervalMin: number, now: string): boolean {
  if (lastFinishedAt === null) return false;
  const elapsedMs = Date.parse(now) - Date.parse(lastFinishedAt);
  return elapsedMs > OVERDUE_FACTOR * pollIntervalMin * 60_000;
}
