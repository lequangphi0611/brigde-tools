/** Số nguyên trong khoảng, hoặc `null` (ô ngưỡng của trang Mức sử dụng và Tốc độ). */
export function parseThreshold(text: string, { min, max }: { readonly min: number; readonly max: number }): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= min && n <= max ? n : null;
}
