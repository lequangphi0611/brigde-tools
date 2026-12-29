const MINUTE = 60_000;

/** Thời lượng viết cho người đọc; hồ sơ và trang phát hiện dùng chung để hai nơi không ra hai số khác nhau. */
export function duration(ms: number): string {
  if (ms < MINUTE) return "dưới 1 phút";
  const m = Math.round(ms / MINUTE);
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ${m % 60 === 0 ? "" : ` ${m % 60} phút`}`;
}
