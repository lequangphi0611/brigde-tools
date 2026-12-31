/**
 * Thời lượng worklog (Câu hỏi 14): `"<h>h <m>m"`, bỏ phần bằng 0 trừ khi cả hai bằng 0 (`0h`, `45m`, `2h`, `1h 30m`); giây lẻ bỏ đi;
 * không quy đổi sang ngày như Jira (`25h`). Giá trị không hợp lệ (âm, không phải số) → `0h`.
 */
export function formatWorklogDuration(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds / 60) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0 && m === 0) return "0h";
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}
