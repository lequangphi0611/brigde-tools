import { addVnDays, vnDaysBetween, type VnDate } from "./vn-date.ts";

/**
 * Chữ chỉ ngày trong tiếng Việt (202 D-1). Chỉ để **kiểm** chữ AI trích có đúng là người dùng nói ngày và khớp ngày AI chọn; không dùng để tự
 * chọn ngày. Đây là danh sách cho phép: cách nói lạ, khoảng nhiều ngày ("mấy hôm nay", "từ thứ 2 đến giờ") hay chữ mơ hồ → không rõ, dòng thành
 * ngày đoán và người dùng xác nhận bằng một lần bấm. Thuần.
 */

/** Một tin của người dùng được làm chứng cho ngày. */
export interface DateText {
  readonly text: string;
  /** `false` khi gửi trước 04:00: "hôm nay", "hôm qua" có thể tính theo ngày làm việc chưa kết thúc. */
  readonly relativeIsClear: boolean;
}

/** Bỏ dấu từng ký tự, giữ nguyên độ dài để vị trí khớp với chữ gốc. */
const foldChar = (c: string): string => {
  const base = c.normalize("NFD").replace(/\p{M}/gu, "").replace("đ", "d");
  return base.length === c.length ? base : c;
};
const plain = (s: string): string => s.normalize("NFC").toLowerCase().normalize("NFC").replace(/\s+/gu, " ").trim();
/** Bỏ dấu một chuỗi đã qua `plain`. */
const fold = (s: string): string => [...s].map(foldChar).join("");

/** Mỗi cách viết: đủ dấu hoặc không dấu hẳn ("thứ tự" không phải "thứ tư", "tôi qua" không phải "tối qua"). */
const either = (words: readonly string[]): string => [...new Set(words.flatMap((w) => [w, fold(w)]))].join("|");
const PARTS = ["sáng", "trưa", "chiều", "tối", "đêm"];
const START = "(?<![\\p{L}\\p{N}/.-])";
const END = "(?![\\p{L}\\p{N}-])";
const WEEKDAYS: Readonly<Record<string, number>> = { "chủ nhật": 0, cn: 0, hai: 1, ba: 2, tư: 3, năm: 4, sáu: 5, bảy: 6, bẩy: 6 };
const WEEKDAY_BY_WORD = new Map(Object.entries(WEEKDAYS).flatMap(([w, n]) => [[w, n], [fold(w), n]] as const));

const EXPRESSION = new RegExp(
  [
    `${START}(?<today>${either(["hôm nay", "hnay", "bữa nay", ...PARTS.map((p) => `${p} nay`)])})${END}`,
    `${START}(?<yesterday>${either(["hôm qua", "hqua", "bữa qua", ...PARTS.map((p) => `${p} qua`)])})${END}`,
    `${START}(?:(?:${either(Object.keys(WEEKDAYS).filter((w) => WEEKDAYS[w] !== 0).map((w) => `thứ ${w}`))}|(?:thứ |thu |t)[2-7])|${either(["chủ nhật", "cn"])})${END}`,
    // Không nhận "28,29/12", "28 và 29/12": hai ngày.
    `${START}(?<!\\d ?(?:,|&|\\+|và|va) ?)(?<d1>\\d{1,2})[/-](?<m1>\\d{1,2})(?:[/-](?<y1>\\d{4}|\\d{2}))?(?![\\p{L}\\p{N}]|[/.-]\\d)`,
    `${START}(?:(?:ngày|ngay) )?(?<d2>\\d{1,2}) (?:tháng|thang) (?<m2>\\d{1,2})(?: (?:năm|nam) (?<y2>\\d{4}))?${END}`,
    `${START}(?:ngày|ngay|hôm|hom) (?<d3>\\d{1,2})(?! ?(?:tháng|thang|tiếng|tieng|giờ|gio|phút|phut|lần|lan|buổi|buoi)|[/.-]\\d|[\\p{L}\\p{N}-])`,
  ].join("|"),
  "gu",
);

/** Từ (bỏ dấu) đứng liền trước khiến chữ chỉ ngày thành khoảng nhiều ngày, việc lặp lại, hay số thứ tự. */
const BLOCK_BEFORE = new Set(
  "may vai cac nhung moi hang ca tu toi den truoc sau mot hai ba bon nam sau bay tam chin muoi lan cai ban buoc nguoi phan muc man dong cot vong".split(" "),
);
/** Từ đứng liền sau: "hôm qua đến giờ", "thứ 2 trở đi". */
const BLOCK_AFTER = new Set("den toi tro".split(" "));
/** Hai chữ chỉ ngày nối bằng các chữ này là một việc trải nhiều ngày. */
const JOINERS = new Set(["va", "voi", "lan", "va ca", ",", "&", "+", "-", "–", "~", "den", "toi"]);

/** Ngày nói không kèm năm hay tuần chỉ khớp ngày gần đây. */
const RECENT_DAYS = { weekday: 13, dayOfMonth: 30, dayMonth: 31 } as const;

interface DayExpression {
  readonly start: number;
  readonly end: number;
  readonly blocked: boolean;
  readonly groups: Readonly<Record<string, string | undefined>>;
  readonly text: string;
}

/** Mọi chữ chỉ ngày của một tin đã qua `plain`. */
function expressionsIn(text: string): DayExpression[] {
  const folded = fold(text);
  let previousEnd = -2;
  const found = [...text.matchAll(EXPRESSION)].map((m) => {
    const start = m.index;
    const adjacent = start - previousEnd <= 1; // "thứ sáu 25/12": từ liền trước là một chữ chỉ ngày khác, không phải từ chặn
    const end = start + m[0].length;
    previousEnd = end;
    const before = adjacent ? "" : /([^ ]+) ?$/u.exec(folded.slice(0, start))?.[1] ?? "";
    const after = /^ ?([^ ]+)/u.exec(folded.slice(end))?.[1] ?? "";
    return { start, end, blocked: BLOCK_BEFORE.has(before) || /^\d+$/.test(before) || BLOCK_AFTER.has(after), groups: m.groups ?? {}, text: m[0] };
  });
  const joined = found.map((e, i) => i > 0 && JOINERS.has(folded.slice(found[i - 1]!.end, e.start).trim()));
  return found.map((e, i) => ({ ...e, blocked: e.blocked || joined[i] === true || joined[i + 1] === true }));
}

function matchesDate(e: DayExpression, date: VnDate, sentOn: VnDate, relativeIsClear: boolean): boolean {
  if (e.groups["today"] !== undefined) return relativeIsClear && date === sentOn;
  if (e.groups["yesterday"] !== undefined) return relativeIsClear && date === addVnDays(sentOn, -1);
  const ago = vnDaysBetween(date, sentOn);
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const d = e.groups["d1"] ?? e.groups["d2"];
  if (d !== undefined) {
    if (Number(d) !== day || Number(e.groups["m1"] ?? e.groups["m2"]) !== month) return false;
    const y = e.groups["y1"] ?? e.groups["y2"];
    return y === undefined ? ago >= 0 && ago <= RECENT_DAYS.dayMonth : (y.length === 2 ? 2000 + Number(y) : Number(y)) === year;
  }
  if (e.groups["d3"] !== undefined) return Number(e.groups["d3"]) === day && ago >= 0 && ago <= RECENT_DAYS.dayOfMonth;
  const digit = /[2-7]$/.exec(e.text)?.[0];
  const weekday = digit !== undefined ? Number(digit) - 1 : (WEEKDAY_BY_WORD.get(e.text) ?? WEEKDAY_BY_WORD.get(e.text.split(" ")[1] ?? ""));
  return weekday === new Date(`${date}T00:00:00Z`).getUTCDay() && ago >= 0 && ago <= RECENT_DAYS.weekday;
}

/** Dài nhất của chữ trích (code point): dài hơn thì AI đang trích cả câu. */
export const MAX_DATE_QUOTE_LENGTH = 100;

/**
 * Người dùng có nói rõ `date` bằng chữ `quote` không (202 D-1): `quote` có thật trong một tin (không phân biệt hoa thường và dấu, đứng riêng),
 * chạm ít nhất một chữ chỉ ngày của tin đó, và mọi chữ chỉ ngày nó chạm đều là một ngày đơn và khớp `date`. Xét trên tin gốc, nên AI trích thiếu
 * ("hôm nay" của "mấy hôm nay", "28/12" của "28/12/2025") không qua được.
 */
export function quoteStatesDate(quote: string, date: VnDate, texts: readonly DateText[], sentOn: VnDate): boolean {
  const phrase = fold(plain(quote)).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (phrase === "" || [...phrase].length > MAX_DATE_QUOTE_LENGTH) return false;
  return texts.some(({ text, relativeIsClear }) => {
    const said = plain(text);
    const folded = fold(said);
    const expressions = expressionsIn(said);
    const isEdge = (c: string | undefined): boolean => c === undefined || !/[\p{L}\p{N}-]/u.test(c);
    for (let at = folded.indexOf(phrase); at !== -1; at = folded.indexOf(phrase, at + 1)) {
      const end = at + phrase.length;
      if (!isEdge(folded[at - 1]) || !isEdge(folded[end])) continue;
      const touched = expressions.filter((e) => e.start < end && e.end > at);
      if (touched.length > 0 && touched.every((e) => !e.blocked && matchesDate(e, date, sentOn, relativeIsClear))) return true;
    }
    return false;
  });
}
