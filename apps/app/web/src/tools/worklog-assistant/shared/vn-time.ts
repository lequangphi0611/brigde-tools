/** Ngày giờ theo giờ Việt Nam, không theo đồng hồ hay múi giờ của máy. */
const VN_OFFSET_MS = 7 * 60 * 60_000;

/** Ngày và giờ VN của một thời điểm ISO. */
export function vnParts(iso: string): { readonly date: string; readonly time: string } {
  const text = new Date(Date.parse(iso) + VN_OFFSET_MS).toISOString();
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

/** 1 (T2) … 7 (CN). */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
