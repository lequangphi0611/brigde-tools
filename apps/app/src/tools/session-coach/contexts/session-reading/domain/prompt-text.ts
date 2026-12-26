/**
 * Chuẩn hoá prompt để so giống nhau (201 AC-6). Kết quả vẫn là chữ của người dùng: chỉ ở bộ nhớ tới khi gom xong một nguồn.
 */
export interface NormalizedPrompt {
  readonly text: string;
  /** Số ký tự đã chuẩn hoá trước khi cắt. */
  readonly length: number;
  /** Có từ phủ định: "push" và "đừng push" giống nhau về chữ mà ngược nghĩa. */
  readonly negated: boolean;
}

export const COMPARE_CHARS = 500;
/** Prompt dài hàng MB là log dán vào; chỉ cần phần đầu để so. */
const SCAN_CHARS = 20_000;

/** Câu đẩy việc: "ok làm tiếp đi nhé", "please continue". Đã bỏ dấu. */
const FILLERS = new Set(
  "tiep tuc ok oke okay okie yes no y n di nhe nha nhi a u uh vang da duoc roi the ban toi minh em anh hay lam giup cho voi cai nay luon thoi dung xong continue please go ahead do it now sure thanks thank you cam on proceed next".split(" "),
);
const JA_FILLERS = /続けて|続き|お願いします|お願い|ください|下さい|はい|了解|進めて/g;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu;
const NEGATION = /(?<!\p{L})(?:đừng|không|chưa|chớ|khoan|khong|chua|đung|don'?t|dont|do not|cannot|can'?t|never|without)(?!\p{L})|ないで|しない|せず|不要|禁止|なし/u;
const MIN_WORDS = 2;
const MIN_CHARS = 9;
const MIN_CJK = 6;

/** Bỏ dấu chữ Latinh; dấu đục của kana (U+3099) phải giữ vì đổi nghĩa. */
const unaccent = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replaceAll("đ", "d");

/** `null`: quá ngắn hoặc chỉ là câu đẩy, không nói lên thói quen nào. */
export function normalizePrompt(raw: string): NormalizedPrompt | null {
  const lower = raw.slice(0, SCAN_CHARS).normalize("NFKC").toLowerCase();
  const stripped = lower
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]{1,20}:\/\/\S+/g, " ")
    // Theo từng từ, để một chuỗi dài không dấu cách không làm biểu thức chạy lùi.
    .replace(/\S+/g, (w) => ((w.match(/[\\/]/g)?.length ?? 0) >= 2 ? " " : w));
  const text = unaccent(stripped)
    .replace(/\d+/g, "0")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  const content = text.replace(JA_FILLERS, " ");
  const cjk = content.match(CJK)?.length ?? 0;
  const words = content.split(" ").filter((w) => w !== "" && !FILLERS.has(w));
  if (cjk < MIN_CJK && (words.length < MIN_WORDS || words.join(" ").length < MIN_CHARS)) return null;
  return { text: text.slice(0, COMPARE_CHARS), length: text.length, negated: NEGATION.test(stripped) };
}
