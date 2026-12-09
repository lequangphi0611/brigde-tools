/** Request/giây hiển thị: một chữ số thập phân, dấu phẩy (vi), không âm. */
export function formatRate(value: number): string {
  const v = Number.isFinite(value) && value > 0 ? value : 0;
  return v.toFixed(1).replace(".", ",");
}
