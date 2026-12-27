import { TECH_NAMES, fold, isCommonWord, isVietnameseSyllable } from "./known-words.ts";
import { CODE_BLOCK, PRIVATE_NAME, outsideLabels, type LabelPattern } from "./labels.ts";
import { BARE_NAMES, COMMON_VIETNAMESE, ENGLISH_OPENERS, OPENING_PAIRS, OPENING_PAIRS_BARE } from "./vietnamese-words.ts";

/**
 * Tên người, tên công ty nhận ra bằng cách viết (212 AC-3): chữ hoa, cách xưng hô. Chữ hoa chỉ được giữ khi biết nó là chữ thường, không phải
 * ngược lại, vì tên khách hàng hay trùng âm tiết ("Hòa Phát"). Tên gõ chữ thường thì không nhận ra được: phải khai ở danh sách từ riêng.
 */
const list = (s: string): ReadonlySet<string> => new Set(s.trim().split(/\s+/));
const SHORT_TECH = list("vue go bun");
const PROPER = list("monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december english vietnamese japanese");
const SPEAKS = /^\s*(?:ơi|nói|bảo|nhắn|dặn|kêu|nhờ|báo|gửi|yêu cầu|muốn|noi|bao|nhan|keu|nho|gui|yeu cau|said|says|asked|asks|wants|wanted|told|mentioned|reported)(?!\p{L})/u;
const PRONOUNS = list("tôi mình em anh chị bạn họ nó ai i you we they he she it who user users");
const TITLE = /(?<![\p{L}\p{N}])(?:mrs?|ms|dr|prof|sir|madam)\.?\s+$/iu;
/** Cách gọi người, gọi khách: chữ viết hoa đứng sau là tên, kể cả khi trùng một chữ thường ("chị Trang", "KHÁCH TIẾN PHÁT"). */
const ADDRESS = /(?<!\p{L})(?:anh|chị|chi|em|cô|chú|bác|ông|bà|bạn|khách|khach|khách hàng|khach hang|công ty|cong ty|cty|tên|sếp|sep)\s+$/iu;
/** Sau các chữ này, chữ thường viết hoa là tên nút, tên cột trên màn hình. */
const SCREEN_PART = /(?<!\p{L})(?:bấm|nhấn|chọn|lọc|bam|nhan|chon|nút|cột|trang|mục|tab|menu|ô|trường|nhãn|phần|màn|màn hình|trạng thái|bảng|form|nhóm|quyền|bước|link|thẻ|tiêu đề|chữ|nut|cot|muc|man|man hinh|trang thai)\s+$/iu;
const LANGUAGE = /(?:^|\s)tiếng\s+$/iu;
const COMMON_FOLDED: ReadonlySet<string> = new Set([...COMMON_VIETNAMESE].map(fold));

const JA = String.raw`\p{Script=Han}\p{Script=Katakana}ー`;
const KANA = String.raw`\p{Script=Hiragana}`;
/** "様式", "君主" không phải cách gọi người; còn "様向け", "さん経由" thì có. */
const HONORIFIC = String.raw`(?:さん|さま|様(?![々式子相態])|(?:氏|君|殿)(?!\p{Script=Han})|くん|ちゃん|先生|部長|課長|社長|係長|主任|店長|PM(?![A-Za-z]))`;
const COMPANY = String.raw`(?:株式会社|有限会社|合同会社|\(株\)|㈱)`;
const AFTER_COMPANY = String.raw`${COMPANY}[\s・]*[${JA}${KANA}\p{Script=Latin}\p{N}・&-]{1,24}?(?=[のはがをにでとへも、。,.()「」\s]|から|まで|様|$)`;
const COMPANY_CHAR = String.raw`[${JA}\p{Script=Latin}\p{N}・&-]`;
const JAPANESE: readonly RegExp[] = [
  // Công ty: từ 株式会社 tới trợ từ hay dấu câu gần nhất; chữ hiragana cũng có thể là tên. Tên đứng trước 株式会社 thì phải xét trước.
  new RegExp(String.raw`(?<!${COMPANY_CHAR}[\s・]?)${AFTER_COMPANY}`, "gu"),
  new RegExp(String.raw`${COMPANY_CHAR}{1,30}[\s・]?${COMPANY}`, "gu"),
  new RegExp(AFTER_COMPANY, "gu"),
  // Người: họ và tên có thể cách nhau; tên chữ Latinh hay hiragana đứng ngay trước さん cũng là tên.
  new RegExp(String.raw`(?<![${JA}])(?!皆|お客|客様|利用者|担当者|管理者|開発者|責任者|関係者|同様|仕様|多様|一様|模様|各位)(?:[${JA}]{1,20}[\s・]){0,2}[${JA}]{1,20}(?=\s?${HONORIFIC})`, "gu"),
  new RegExp(String.raw`(?<!${KANA})(?!みな|たく|おきゃく|この|その|あの|どの|お(?:父|母|兄|姉|客))[${KANA}]{2,6}(?=さん|様(?!々)|君|くん|ちゃん|氏)`, "gu"),
  /(?<![\p{Script=Latin}\p{N}])[\p{Script=Latin}\p{N}.-]{2,30}(?:\s[\p{Script=Latin}]{2,30})?(?=\s?(?:さん|さま|様|氏|君|くん))/gu,
  new RegExp(String.raw`(?<![${JA}])(?!弊社|当社|御社|貴社|他社|自社|会社|各社|本社|両社|支社|同社)[${JA}]{1,20}社(?!(?![製向宛用内側担様])\p{Script=Han})`, "gu"),
  /(?<=(?:担当|担当者|顧客|顧客名|客先|取引先|氏名|名前|作成者|依頼者|レビュアー|会社名)\s?[：:]\s?)[^\s、。,()「」]{1,30}/gu,
  new RegExp(String.raw`[${JA}]{1,20}(?:銀行|商事|電機|工業|製作所|物産|製薬|建設|不動産|証券|商店)`, "gu"),
  /(?<=(?:担当|担当者|責任者)は\s?)(?!私|僕|俺|誰|未定|不明|別|同じ|自分)[\p{Script=Han}\p{Script=Katakana}ー]{1,8}(?=です|でし|だ|が|、|。|$)/gu,
  // Địa chỉ.
  /(?:東京都|北海道|京都府|大阪府|\p{Script=Han}{2,3}県)[^\s、。,()「」]{1,40}/gu,
  /[\p{Script=Han}\p{Script=Katakana}ー]{2,20}(?:ビル(?!ド)|マンション|タワー)/gu,
];

/** Đầu dòng, sau dấu kết câu, sau tên lệnh `/…`: chữ hoa ở đây là bình thường. */
const SENTENCE_START = /(?:^|\n|(?:^|\n)\/[\w:-]{1,60}|\[khối-code\]|[.?!…。;])(?:[\s"“'‘(•*>–—\-]|\p{Extended_Pictographic}|\uFE0F|[✓✔✗✘→]|\[[ xX]?\]|\([ xX]?\))*$/u;
/** Giữa dòng, sau dấu hai chấm, ngoặc, nháy, gạch: vẫn có thể là đầu câu, nhưng hay là tên hơn ("Phụ trách: Tuấn"). */
const AFTER_MARK = /[:,("“”'‘「『、」』–—•*>]\s*$|\s-\s*$/u;

interface Word {
  readonly text: string;
  readonly at: number;
  readonly end: number;
}

/** Đầu vào còn nguyên xuống dòng: đầu dòng là đầu câu. */
export function withoutNames(raw: string, labels: LabelPattern): string {
  let text = raw;
  for (const re of JAPANESE) text = outsideLabels(text, labels, (s) => s.replace(re, PRIVATE_NAME));
  text = outsideLabels(text, labels, (s) => s.replace(/@[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, PRIVATE_NAME));
  // Che nhãn bằng dấu cách cùng độ dài để vị trí không đổi; riêng khối code là ranh giới câu.
  const words = text.replace(labels, (l) => (l === CODE_BLOCK ? "\n".padStart(l.length) : "\u0000".repeat(l.length)));
  const found: Word[] = [...words.matchAll(/\p{Script=Latin}[\p{Script=Latin}\p{N}'’]*/gu)].map((m) => ({ text: m[0], at: m.index, end: m.index + m[0].length }));
  const accented = fold(words) !== words.toLowerCase();
  /** Chữ thường, không trùng tên ai hay gặp. Câu gõ không dấu thì "Tuan" là "tuần" hay "Tuấn" không phân biệt được: coi là tên. */
  const common = (w: string): boolean => COMMON_VIETNAMESE.has(w) || (!accented && !BARE_NAMES.has(w) && (COMMON_FOLDED.has(w) || w === "minh"));
  const paired = (a: Word | undefined, b: Word | undefined): boolean => a !== undefined && b !== undefined && b.at - a.end === 1 && (accented ? OPENING_PAIRS : OPENING_PAIRS_BARE).has(`${a.text} ${b.text}`.toLowerCase());
  /** "Thành công" mở đầu câu; "Thành Công" thì là tên. */
  const opener = (a: Word, b: Word | undefined): boolean => paired(a, b) && !/^\p{Lu}\p{Ll}/u.test(b?.text ?? "");
  const isTech = (w: string): boolean => {
    const lower = w.toLowerCase();
    // "LAN" là mạng, "Lan" là người.
    if (/^\p{Lu}\p{Ll}+$/u.test(w) && isVietnameseSyllable(w)) return SHORT_TECH.has(lower);
    return TECH_NAMES.has(lower) || TECH_NAMES.has(lower.replace(/s$/, "")) || PROPER.has(lower);
  };
  const isCap = (w: Word | undefined): w is Word => w !== undefined && /^\p{Lu}/u.test(w.text);
  const joined = (a: Word | undefined, b: Word | undefined): boolean => a !== undefined && b !== undefined && /^[ .&-]{1,3}$/.test(words.slice(a.end, b.at));

  const named: boolean[] = [];
  const isName = (w: Word, i: number): boolean => {
    if (!isCap(w) || /^I(?:['’]|$)/.test(w.text)) return false;
    const before = words.slice(Math.max(0, w.at - 64), w.at);
    if (TITLE.test(before)) return true;
    // Có chữ số hay chữ hoa ở giữa (`PR57`, `readFile`): bước giữ từ biết trước xét.
    if (/\p{N}|\p{Ll}\p{Lu}/u.test(w.text)) return false;
    const lower = w.text.toLowerCase();
    const [previous, next] = [found[i - 1], found[i + 1]];
    // "Ben: xem giúp": gọi tên ở đầu dòng; câu không dấu thì "Ben" trông như "bên".
    if (!accented && isVietnameseSyllable(w.text) && !isCommonWord(w.text) && /^\s?[:,]/.test(words.slice(w.end, w.end + 2)) && !/^(?:vay|the|sao|roi|dung|sai|con|nay|nhu|khong|khoan|xong|thoi|a|ua|u|vang|da|tiep)$/.test(lower)) return true;
    if (isTech(w.text)) return false;
    // Chữ viết hoa nối ngay sau một tên là phần còn lại của tên đó.
    if (named[i - 1] === true && previous !== undefined && w.text.length > 1 && (joined(previous, w) || (accented && /^(?:\0+)?,\s$/.test(words.slice(previous.end, w.at)) && !opener(w, next)))) return true;
    // "React Query", "Claude Code".
    if (previous !== undefined && isTech(previous.text) && joined(previous, w) && isCommonWord(w.text) && !isVietnameseSyllable(w.text)) return false;
    const syllable = isVietnameseSyllable(w.text);
    if (w.text.length > 1 && /^[\p{Lu}'’]+$/u.test(w.text)) {
      if (ADDRESS.test(before) && syllable) return true;
      if (common(lower) || paired(w, next) || paired(previous, w)) return false;
      return !isCommonWord(w.text) || (syllable && !ENGLISH_OPENERS.has(lower) && accented);
    }
    if (w.text.length === 1) return w.text > "\u007f" && !common(lower);
    if (LANGUAGE.test(before)) return false;
    if (named[i - 1] !== true && paired(previous, w)) return false;
    const usual = common(lower) || opener(w, next);
    const starts = w.at === 0 || SENTENCE_START.test(before);
    // Giữa câu, người Việt chỉ viết hoa tên riêng, tên nút bấm, và "Bước 2".
    if (!starts) return AFTER_MARK.test(before) ? !(usual || ENGLISH_OPENERS.has(lower)) : !((usual || paired(w, next)) && !ADDRESS.test(before) && (SCREEN_PART.test(before) || /^\s\d/.test(words.slice(w.end, w.end + 2))));
    // "Mark said", "Long ơi", "Dung noi la": từ thường mà làm chủ ngữ của lời nói.
    const speaks = SPEAKS.test(words.slice(w.end, w.end + 14));
    if (usual) return speaks && !accented && /^(?:dung|minh)$/.test(lower) && !/^\s*(?:noi|bao|nhan|nho|gui|yeu)/.test(words.slice(w.end, w.end + 8));
    if (!accented && BARE_NAMES.has(lower) && !ENGLISH_OPENERS.has(lower)) return true;
    if (joined(w, next) && isCap(next) && next.text.length > 1 && !isTech(next.text) && !common(next.text.toLowerCase()) && !ENGLISH_OPENERS.has(lower)) return true;
    if (!isCommonWord(w.text)) return true;
    return !PRONOUNS.has(lower) && speaks;
  };
  let [out, last] = ["", 0];
  found.forEach((w, i) => {
    named[i] = isName(w, i);
    if (named[i] !== true) return;
    out += `${text.slice(last, w.at)}${PRIVATE_NAME}`;
    last = w.end;
  });
  return (out + text.slice(last)).replace(/\[tên-riêng\](?:[\s.&-]{0,2}\[tên-riêng\])+/g, PRIVATE_NAME);
}
