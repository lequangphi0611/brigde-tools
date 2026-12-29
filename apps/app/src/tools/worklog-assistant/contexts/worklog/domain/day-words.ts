import { addVnDays, type VnDate } from "./vn-date.ts";

/**
 * Chữ chỉ ngày trong tiếng Việt (202 D-1). Chỉ để **kiểm** chữ AI trích có đúng là nói ngày và khớp với ngày AI chọn; không dùng để tự tìm
 * ngày trong tin. Dạng lạ → coi như không phải chữ chỉ ngày (dòng thành ngày đoán, người dùng xác nhận bằng một lần bấm). Thuần.
 */

/** Chữ thường, bỏ dấu (gồm đ), gộp khoảng trắng: người dùng hay gõ không dấu mà AI chép lại có dấu. */
export function foldVietnamese(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/\s+/gu, " ").trim();
}

const PART_OF_DAY = "(?:sang|trua|chieu|toi|dem)";
const TODAY = new RegExp(`\\b(?:hom nay|hnay|bua nay|${PART_OF_DAY} nay)\\b`, "g");
const YESTERDAY = new RegExp(`\\b(?:hom qua|hqua|bua qua|${PART_OF_DAY} qua)\\b`, "g");
const DAY_MONTH = /\b(\d{1,2})[/.-](\d{1,2})\b/g;
const DAY_THANG_MONTH = /\b(\d{1,2}) thang (\d{1,2})\b/g;
const DAY_OF_MONTH = /\b(?:ngay|mung|hom) (\d{1,2})\b/g;
const WEEKDAY = /\b(?:thu (hai|ba|tu|nam|sau|bay|[2-7])|t([2-7])|(chu nhat|cn))\b/g;
const WEEKDAY_NAMES: Readonly<Record<string, number>> = { hai: 1, ba: 2, tu: 3, nam: 4, sau: 5, bay: 6 };

/**
 * Chữ `quote` có nói ngày và ngày đó khớp `date` không. Mọi chữ chỉ ngày nhận ra được trong `quote` đều phải khớp: "hôm nay", "chiều qua" theo
 * `sentOn`; "thứ 6", "T6", "CN" theo thứ của `date`; "28/12", "ngày 28" theo ngày (và tháng). Buổi đứng một mình ("sáng", "chiều") không
 * nói ngày. `relativeIsClear` = false (gửi trước 04:00): "hôm nay", "hôm qua" có thể tính theo ngày làm việc chưa kết thúc nên không coi là rõ.
 */
export function quoteStatesDate(quote: string, date: VnDate, ctx: { readonly sentOn: VnDate; readonly relativeIsClear: boolean }): boolean {
  const text = foldVietnamese(quote);
  const [, month = 0, day = 0] = date.split("-").map(Number);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const checks: boolean[] = [];
  for (const _ of text.matchAll(TODAY)) checks.push(ctx.relativeIsClear && date === ctx.sentOn);
  for (const _ of text.matchAll(YESTERDAY)) checks.push(ctx.relativeIsClear && date === addVnDays(ctx.sentOn, -1));
  for (const pattern of [DAY_MONTH, DAY_THANG_MONTH]) for (const m of text.matchAll(pattern)) checks.push(Number(m[1]) === day && Number(m[2]) === month);
  for (const m of text.matchAll(DAY_OF_MONTH)) checks.push(Number(m[1]) === day);
  for (const m of text.matchAll(WEEKDAY)) checks.push((m[3] !== undefined ? 0 : m[2] !== undefined ? Number(m[2]) - 1 : (WEEKDAY_NAMES[m[1]!] ?? Number(m[1]) - 1)) === weekday);
  return checks.length > 0 && checks.every(Boolean);
}
