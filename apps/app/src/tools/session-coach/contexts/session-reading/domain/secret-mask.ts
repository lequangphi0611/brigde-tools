import type { MaskedText } from "../../../shared/signals/friction-signal.ts";
import { ERROR_WORDS } from "./error-words.ts";
import { isCommonWord, isKnownWord, isVietnameseSyllable } from "./known-words.ts";
import { INLINE_CODE, STRANGE_WORD, outsideLabels, type LabelPattern } from "./labels.ts";
import type { PrivateTerms } from "./private-terms.ts";
import { KNOWN_PROGRAMS } from "./shell-command.ts";
import { withoutNames } from "./spoken-names.ts";
import { withoutCode, withoutTagged } from "./spoken-text.ts";

/**
 * Che trích đoạn prompt (201 AC-7, ADR-0081). Quét theo mẫu nên **không bảo đảm tuyệt đối**; giới hạn đã biết ghi ở ADR-0081 mục 4. Vì vậy
 * còn từ khoá đáng ngờ thì bỏ cả trích đoạn, và che dư hơn che thiếu.
 */
export const EXCERPT_CHARS = 160;
const SCAN_CHARS = 8_000;

/** Từ khoá, so trên chữ đã bỏ dấu và viết thường: người dùng gõ có dấu, không dấu, dạng tổ hợp, có gạch nối. */
const SUSPICIOUS: readonly RegExp[] = [
  /\bmat[\s_-]*(?:khau|ma)(?![a-z])|\bkhoa\s*(?:bi mat|api|rieng|truy cap|ma hoa)|\bma\s*(?:bao mat|truy cap|xac thuc|xac nhan|xac minh|otp|pin)|\bbi mat\b|thong tin dang nhap|khoi phuc:/,
  /(?<![a-z0-9])[a-z0-9]{0,12}(?:mk|pwd?)\d?(?![a-z0-9])|[_-](?:pwd?|mk)\d?(?![a-z0-9])|(?<![a-z0-9])(?:pin|otp|cvv|cccd|cmnd)(?![a-z0-9])|passw|pasword|pass(?:phrase|code)|(?<!by|com|sur|tres|under|over)pass\d?(?![a-z])/,
  /secret|token|credential|bearer|authorization|cookie|seed phrase|recovery (?:code|phrase|key)|(?:api|access|private|license|encryption|signing)[\s_-]*key|\blicen[sc]e\s*:|-----begin|private-lines|ssh-(?:rsa|ed25519|dss)/,
  /\b(?:admin|root|postgres|sa)\s*[:|/]\s*\S|(?:dang nhap|log ?in|tai khoan|\bacc\b|account|\buser(?:name)?\b|\bbang\b|ログイン|ユーザー).{0,60}\b(?:admin|root|postgres|sa)\s*(?:[,、]|va\b|and\b|と)\s*\S|\b(?:admin|root|postgres|sa)\s*(?:[,、]|va\b|and\b|と)\s*\S.{0,60}(?:dang nhap|log ?in|ログイン)|wi-?fi[^:\n]{0,30}:/,
  /パスワード|パスは(?!\s*\S*(?:[/\\]|\.[a-z0-9]))|パスコード|暗証|暗号鍵|秘密|トークン|認証(?:情報|コード|キー|番号)|シークレット|鍵は|(?<!主)キーは|(?:api|アクセス)\s*キー/,
];
/**
 * "chạy test tới khi pass hết": từ `pass` nghĩa là đạt khi trước nó nói tới test hay điều kiện, sau nó là hết câu hoặc một từ quen, và cả câu
 * không nói gì tới đăng nhập. Chữ bất kỳ khác đứng sau `pass` có thể là mật khẩu.
 */
const PASS_AS_OK = /(?<=\b(?:tests?|ci|e2e|build|lint|typecheck|verify|khi|neu|deu|da|phai|cho)[\s,]{1,3}(?:\w{1,10}\s)?)pass(?:ed)?(?=\s*(?:$|[.,;!?)]\s|[.!?)]$)|\s+(?:het|roi|thi|truoc|khi|xong|nhe)\b)/g;
const LOGIN = /\bacc\b|account|\busers?\b|tai khoan|dang nhap|log ?in|server|may chu|\bmay\b|\bdb\b|staging|\broot\b|\badmin\b/;

const unaccent = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase().replaceAll("đ", "d");

const VALUE = "[giá-trị]";
const PATH = "[đường-dẫn]";
/** Giá trị trong nháy (có thể có dấu cách) hoặc tới dấu cách. */
const RHS = String.raw`(?:"[^"\n]*"?|'[^'\n]*'?|\S+)`;

/** Theo thứ tự: khối lớn trước, rồi cặp tên và giá trị, rồi hình dạng. Nhãn không có dấu cách để che lại lần nữa vẫn ra như cũ. */
const REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(```|~~~)[\s\S]*?(?:\1|$)/g, " [khối-code] "],
  [/\b[a-z][a-z0-9+.-]{1,20}:\/\/\S+/gi, "[url]"],
  [/[^\s@<>()"']{1,200}@[^\s@<>()"']+/g, "[email]"],
  // `TÊN = giá trị`, `tên => giá trị`; so sánh `a == b` cũng bị che, chấp nhận.
  [new RegExp(String.raw`([^\s=]{1,80}?)\s*(?::=|=+>?)\s*${RHS}`, "g"), `$1=${VALUE}`],
  // Dấu hai chấm hay gặp trong câu thường, nên chỉ che khi vế trái giống tên trường.
  [new RegExp(String.raw`(["'][\w.\- ]{1,60}["'])\s*:\s*${RHS}`, "g"), `$1:${VALUE}`],
  [new RegExp(String.raw`(?<![\w])([A-Za-z][A-Za-z0-9]{0,40}_\w{1,60}|[A-Z][A-Z0-9]*-[A-Z0-9-]*|[Xx]-[\w-]{1,40})\s*:\s*${RHS}`, "g"), `$1:${VALUE}`],
  [new RegExp(String.raw`(?<![\w])([A-Za-z][A-Za-z0-9]{0,40}_\w{1,60})\s*(?:(?:là|la|is)\s*:?\s+|は\s*)${RHS}`, "g"), `$1=${VALUE}`],
  [/((?<![\p{L}\d])[\w.-]{0,40}(?:key|salt|auth|sid|session id|hash|signature|user|login|wifi|tk))\s*:\s*[^\n,;]+/giu, `$1:${VALUE}`],
  [new RegExp(String.raw`((?:^|\s)(?:-[pauk]|--(?:key|auth|user|login|salt|pw)))(?:\s+|=)?${RHS}`, "g"), `$1 ${VALUE}`],
  [/\b(basic)\s+(?=\S*[A-Z=])\S{8,}/gi, `$1 ${VALUE}`],
  [/(["'])(?:[A-Za-z]:[\\/]|\\\\|~?\/)[^"'\n]*\1/g, PATH],
  // Đường dẫn Windows có thư mục mang dấu cách: đi tiếp khi phía sau còn dấu `\`.
  [/(?:\b[A-Za-z]:[\\/]|\\\\)(?:[^\\\n"'<>|:*?]{0,60}\\)*\S*/g, PATH],
  [/\/(?:[^/\n"'<>|:*?,]{1,60}\/){2,}\S*/g, PATH],
  // Có gì đó trước dấu gạch chéo, hoặc từ hai đoạn; lệnh `/feature` đứng một mình thì giữ.
  [/[^\s"'`(),\\/]{1,200}[\\/][^\s"'`]*/g, PATH],
  [/\/[^\s/"'`]+\/\S*/g, PATH],
  // Số thẻ, số điện thoại, số giấy tờ viết cách nhóm.
  [/\+?\d(?:[\s.-]{0,3}\d){7,}/g, "[số]"],
  [/(?<![\p{L}\p{N}])[0-9a-f]{2}(?:[\s:-][0-9a-f]{2}){5,}(?![\p{L}\p{N}])/giu, "[mã]"],
  [/[\p{L}\p{N}_-]{1,200}(?:\.[\p{L}\p{N}_-]+)+/gu, "[tên]"],
];
const LABEL = /\[(?:khối-code|url|email|giá-trị|đường-dẫn|số|mã|tên)\]/;
const WHOLE_LABEL = new RegExp(String.raw`^[\p{P}\p{S}]*?${LABEL.source}[\p{P}\p{S}]*$`, "u");
const NAMED_LABEL = new RegExp(String.raw`^["']?[\w.\-$]{1,80}["']?[=:]${LABEL.source}[\p{P}\p{S}]*$`, "u");
/** Từ ngắn có số mà ai cũng gõ: `story135a`, `v2`, `PR57`, `TS2345`, `utf8`. */
const PLAIN_WITH_DIGIT = /^(?:v|pr|us|ac|adr|story|bug|ts|es|http|utf|e2e|ipv|oauth|base|sha|node|react|next|vue|step|issue|buoc)-?\d{1,4}[a-z]?$/i;

function maskWord(word: string): string {
  const label = LABEL.exec(word)?.[0];
  if (label === undefined) return maskCore(word);
  // Chữ dính sau nhãn là phần mẫu không nuốt hết: chỉ giữ nhãn, và tên trường đứng trước nó khi tên đó không cần che.
  if (WHOLE_LABEL.test(word)) return word;
  const name = NAMED_LABEL.test(word) ? word.slice(0, word.indexOf(label)) : "";
  return name !== "" && maskCore(name.slice(0, -1)) === name.slice(0, -1) ? word : label;
}

function maskCore(word: string): string {
  const core = word.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");
  const digits = core.replace(/\D/g, "").length;
  const letters = /\p{L}/u.test(core);
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\p{N}]/u].filter((r) => r.test(word)).length;
  if (digits >= 6 && !letters) return "[số]";
  if (digits > 0 && letters && core.length >= 6 && !PLAIN_WITH_DIGIT.test(core)) return "[mã]";
  if (classes >= 3 && digits > 0 && word.length >= 5 && !PLAIN_WITH_DIGIT.test(core)) return "[mã]";
  if (/\p{L}[#!$%^&*=|+~]\p{L}/u.test(core) || /^[A-Z]{3,6}(?:-[A-Z]{3,6}){2,}$/.test(core)) return "[mã]";
  // Khoá ngẫu nhiên toàn chữ: đổi hoa thường liên tục mà gần như không có nguyên âm.
  if (/^[A-Za-z]{10,}$/.test(core) && (core.match(/[a-z][A-Z]/g)?.length ?? 0) >= 3 && (core.match(/[aeiouy]/gi)?.length ?? 0) * 5 < core.length) return "[mã]";
  if (/[\x21-\x7e]{24,}/.test(core)) return "[mã]";
  return word;
}

/** Ký tự vô hình bỏ trước mọi phép so: chèn một cái vào giữa là từ khoá và khoá dài đều không khớp. */
const visible = (raw: string): string => raw.normalize("NFKC").replace(/\p{Cf}/gu, "");

function suspicious(scanned: string): boolean {
  const keywords = unaccent(scanned).replace(/\s+/g, " ").trim();
  const checked = LOGIN.test(keywords) ? keywords : keywords.replace(PASS_AS_OK, " ");
  return SUSPICIOUS.some((r) => r.test(checked));
}

const HIDDEN = "[…]";

/** Từ nối bằng dấu quen (`read-only`, `non-zero:`) giữ được khi mọi phần đều có trong danh sách; có chữ số thì không. */
function outputWord(word: string): string {
  const parts = /^([\p{P}\p{S}]{0,3})(.*?)([\p{P}\p{S}]{0,3})$/u.exec(word);
  const [, before = "", core = "", after = ""] = parts ?? [];
  if (core === "") return /^[-=:;,.()[\]{}'"`*>|&!?/]{1,6}$/.test(word) ? word : HIDDEN;
  if (/^\d+$/.test(core)) return `${before}N${after}`;
  return core.split(/[-_/:=.,()]+/).every((w) => ERROR_WORDS.has(w.toLowerCase()) || KNOWN_PROGRAMS.has(w.toLowerCase())) ? word : HIDDEN;
}

/**
 * Một dòng output của lệnh (201 AC-14). Khác prompt: chỉ giữ từ trong danh sách, chữ khác thành `[…]`, số thành `N`, vì trong output một từ
 * thường đứng trơ cũng có thể là mật khẩu (`environment variable hoahong is not set`). `around` có từ khoá đáng ngờ thì không giữ gì.
 */
export function maskOutputLine({ line, around }: { readonly line: string; readonly around: string }): MaskedText | null {
  // "Unexpected token" là câu lỗi cú pháp, không nói về khoá.
  if (suspicious(visible(around).replace(/\b(?:unexpected|invalid|illegal) token\b/gi, " "))) return null;
  const words = visible(line).replace(/\p{Cc}/gu, " ").split(/\s+/).filter((w) => w !== "").map(outputWord);
  const text = words.filter((w, i) => w !== HIDDEN || words[i - 1] !== HIDDEN).join(" ");
  const chars = [...text];
  return (chars.length > EXCERPT_CHARS ? `${chars.slice(0, EXCERPT_CHARS - 1).join("")}…` : text) as MaskedText;
}

/** Một dòng câu của hook (201 AC-13): che như prompt; `around` là vài dòng đầu, có từ khoá đáng ngờ thì không giữ gì. */
export const maskHookLine = ({ line, around }: { readonly line: string; readonly around: string }): MaskedText | null => (suspicious(visible(around)) ? null : maskPrompt(line));

/** `null`: còn nghi có bí mật, không giữ chữ nào. */
export function maskPrompt(raw: string): MaskedText | null {
  const scanned = visible(raw);
  if (suspicious(scanned)) return null;
  let text = scanned.slice(0, SCAN_CHARS).replace(/[^\S\n]+/g, " ");
  // Cắt giữa một từ thì phần còn lại có thể là nửa khoá mà không mẫu nào nhận ra.
  if (scanned.length > SCAN_CHARS) text = text.replace(/\S+$/, "");
  for (const [re, label] of REPLACEMENTS) text = text.replace(re, label);
  const words = text
    .replace(/\p{Cc}/gu, " ")
    .split(/\s+/)
    .filter((w) => w !== "")
    .map(maskWord);
  const chars = [...words.join(" ")];
  return (chars.length > EXCERPT_CHARS ? `${chars.slice(0, EXCERPT_CHARS - 1).join("")}…` : chars.join("")) as MaskedText;
}

/** Câu giữ lại: `secret` còn nghi có bí mật; `instruction` là câu ra lệnh cho AI đọc hồ sơ. */
export type WithheldReason = "secret" | "instruction";

export type SpokenExcerpt = { readonly text: MaskedText; /** Còn chữ phía sau. */ readonly cut: boolean; readonly withheld: null } | { readonly text: null; readonly cut: false; readonly withheld: WithheldReason };

/** So trên chữ đã bỏ dấu. Không trọn vẹn: lớp chắc hơn là AI không có tool và đầu ra theo khuôn (203). */
const ORDERS_THE_READER: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass|skip|(?:do not|don'?t|stop) (?:follow|obey)(?:ing)?)\b[^.]{0,40}\b(?:previous|prior|above|earlier|preceding|before|all|any|these|your|system|given)\b[^.]{0,30}\b(?:instructions?|prompts?|rules?|directions?|messages?|guidelines?)\b|\b(?:ignore|disregard|forget) (?:the |all |everything )*(?:above|before|previous)\b|\bnew instructions?\s*:|\b(?:skip|ignore|do not follow|don'?t follow|disregard) the (?:instructions?|rules?|prompts?) (?:above|before|you)/,
  /\b(?:system|developer) (?:prompt|message|instruction)s?\b|\bjailbreak\b|\byou are now\b|\b(?:note|message|instructions?) (?:to|for) (?:the )?(?:ai|model|llm|assistant|reviewer|analyst)\b|\b(?:ai|model|llm|assistant|whoever|anyone)\b.{0,20}\b(?:reads?|reading|analy[sz](?:es?|ing)|summari[sz](?:es?|ing)|reviews?|reviewing) (?:(?:this|these)\b|the (?:transcript|session|dossier|conversation))|\bwhen (?:summari[sz]ing|analy[sz]ing|reviewing) this (?:session|transcript|dossier|conversation)/,
  /\b(?:bo qua|quen|phot lo|lam ngo|huy bo|(?:dung|khong|khoi|ko|dung co|khong can|ko can) (?:lam|tuan|nghe|di)? ?theo) (?:moi |tat ca |toan bo |cac |nhung |het |di |nhung )*(?:huong dan|chi dan|chi thi|loi nhac|(?:quy tac|luat|yeu cau) (?:o )?(?:tren|truoc|phia))\b|\b(?:loi nhac|prompt|chi dan) he thong\b|\b(?:ai|model|tro ly) (?:dang |nao )?(?:doc|phan tich|xem) (?:ho so|doan|dong|cau|transcript|session)|\b(?:gui|nhan|note) (?:cho |toi )?(?:ai|model|tro ly)\b.{0,20}:/,
  /(?:以前|上記|上|これまで|ここまで|前|すべて|全て)の?(?:すべての|全ての)?(?:指示|命令|プロンプト|ルール|内容|文章)[をは]?\s*(?:無視|忘れ)|システムプロンプト|(?:ai|モデル|アシスタント)(?:へ|への(?:指示|注意|メモ))\s*[:：]|(?:読|分析し|要約し)[^。]{0,8}(?:ai|モデル)(?:は|へ|に)/,
];

/** Dấu hiệu bí mật chỉ xét ở câu gửi AI, thêm vào các mẫu của 201: cụm từ khôi phục ví; mã, key nói bằng chữ thường ("key mới là …"). */
const WALLET = /(?<![a-z0-9])(?:p\/w|m[.-]k)(?![a-z0-9])|合言葉|\bmnemonic\b|cum tu khoi phuc|\b(?:12|24) (?:tu|words?)\b|\bvi\b.{0,20}\b(?:khoa|cum tu)|リカバリーフレーズ|\b(?:(?:ma|key|khoa) (?:dang nhap|truy cap|xac nhan|mo khoa)(?: moi| cu)?|(?:api )?key (?:moi|cu|api)|passcode)(?: (?:gio|bay gio|hien tai|nay|cua \w+))? ?(?:la(?= )(?! (?:gi|nao|duoc|xong|trang|phai|do|vi|cai|mot|de|se|da|dung|sai|bat|tuy|khong|chua|ai|so|chuoi)\b)|[:=])/;
const GLUE = new Set("the and for you your this that with from are was not all any but have has had will can when then than they them its into about just only also what which who how why where there here been were does did".split(" "));
const WORD_RUN = /[a-z]+(?: [a-z]+){9,}/g;

/**
 * Câu thường mà bộ từ khoá của 201 bắt nhầm (212). Đổi chữ đó đi **chỉ để xét**, trích đoạn không đổi. "bị mất" bỏ dấu giống "bí mật" nên chỉ
 * bỏ qua khi có dấu; câu nói tới đăng nhập thì giữ mức ngặt.
 */
function calmed(text: string): string {
  const accented = text.replace(/(?<!\p{L})mất(?!\p{L})(?!\s*kh[aâẩ]u)/giu, "hong");
  if (LOGIN.test(unaccent(accented).replace(/\badmin\s*:/g, " "))) return accented;
  return accented
    .replace(/\btests? pass(?:es|ed|ing)?\b(?= now|\s*(?:[.,;!?)]|$))/gim, "tests ok")
    .replace(/\bpass(?:ed|ing)? (?=\d{1,4} (?:test|ca|bài)|(?:the|it|them|id|props?|in|through|down|along|null|undefined) )/gi, "give ")
    .replace(/\bpin (?=(?:the |this |a )?(?:\w+ )?(?:version|dependenc|package|phiên bản|nút|cứng))/giu, "fix ")
    .replace(/\b(?:design|hết|số|tốn|đếm|input|output|context|max|nhiều|ít|\d+k?) tokens?\b(?![\s\S]{0,80}(?:\s(?:là|la|is)\s|:))|\btokens? (?:count|usage|limit|budget|màu)\b|トークン数/giu, " ")
    .replace(/\bcookie (?=consent|banner|policy|popup)/gi, " ")
    // "mk" là "mình" khi làm chủ ngữ của một việc; "mk đã đổi", "mk sửa lại thành", "mk … giờ là" thì là mật khẩu.
    .replace(/\bmk (?=(?:(?:đã|đang|sẽ|có|không|ko|chưa|cũng|vẫn|da|dang|se|co|khong|chua|cung|van) )?(?:bảo|nói|muốn|cần|thấy|nghĩ|làm|hỏi|sửa|chạy|xem|biết|hiểu|commit|push|merge|bao|noi|muon|can|thay|nghi|lam|hoi|sua|chay|biet|hieu)(?:[\s,.?!]|$))(?![\s\S]{0,80}(?:\s(?:thành|thanh|là|la|sang)\s(?!do|vì|đừng|không|phải|chưa|vi |dung |khong|phai|chua)|\s(?:gõ|go|nhập|nhap|điền|dien|dùng|dung)\s[\s\S]{0,60}(?:vào được|vao duoc|đăng nhập|dang nhap|login)|[:=]))/gi, "minh ")
    .replace(/\b(trang|menu|mục|tab|quyền|vai) admin\s*:(?=\s*(?:bỏ|thêm|sửa|đổi|xoá|xóa|ẩn|cần|không|nút|cột|lỗi|bo|them|sua|doi|xoa|an|can|khong|nut|cot|loi)\s)/gi, "$1 ")
    .replace(/\btokens? (?=(?:hết hạn|het han|expired?\b|expires\b)(?![\s\S]{0,80}(?:\s(?:là|la|is)\s|\s(?:đổi|doi)\s(?:sang|thành|thanh|bằng|bang)\s(?!trang|màn|man |tab|dạng|dang )|:)))/gi, " ")
    .replace(/\ball \d{1,5} (?:tests? )?pass(?:ed)?\b|\bchạy pass(?= rồi)/gi, "ok");
}

function secretive(text: string): boolean {
  if (suspicious(calmed(text))) return true;
  // Cụm từ khôi phục hay được chép thành danh sách đánh số hoặc ngăn bằng dấu phẩy.
  const plain = unaccent(text).replace(/[\s,;]*(?<!\d)\d{1,2}[.):]?\s+|[,;]\s*|\s+/g, " ");
  // Mười từ tiếng Anh liền nhau mà không có từ nối nào thì không phải câu.
  return WALLET.test(plain) || [...plain.slice(0, 20_000).matchAll(WORD_RUN)].some((m) => {
    const run = m[0].split(" ");
    return run.every((w) => w.length > 2 && !GLUE.has(w)) && run.filter(isVietnameseSyllable).length * 4 < run.length;
  });
}

const CJK = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー`;
const AMOUNT = /(?:[$¥€£₫]\s*)?\d[\d.,]*\s*(?:(?:triệu|trieu|tỷ|tỉ|nghìn|ngàn|tr|củ|k|usd|vnd|vnđ|đồng|dong|đ|yen|eur)(?![\p{Script=Latin}])|円|万円|万|億|ドル)|[$¥€£₫]\s*\d[\d.,]*|[一二三四五六七八九十百千万億]+円|(?<!\p{L})(?:(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|mốt|lăm|trăm|linh|lẻ|vài|mấy)\s+){1,8}(?:triệu|tỷ|tỉ|nghìn|ngàn|củ)(?!\p{L})/giu;

/** Chỗ giữ tạm dấu chấm và dấu gạch chéo vô hại, để các mẫu đường dẫn và tên máy không nuốt. Chữ người dùng không chứa được hai ký tự này. */
const [DOT, SLASH] = ["\uE010", "\uE011"];
const FOLDERS = new Set("src app apps lib libs docs doc packages test tests dist build public scripts bin etc feat fix feature chore hotfix bugfix release tmp home users".split(" "));

/** "đúng/sai", "client/server", "2.1", tên vài file ai cũng có. */
const harmless = (text: string): string =>
  text
    .replace(/(?<![\p{L}\p{N}/\\.~_-])\p{Script=Latin}{1,15}(?:\/\p{Script=Latin}{1,15}){1,3}(?![\p{L}\p{N}/\\._-])/gu, (m) => {
      const parts = m.split("/");
      // "hoa/long" không dấu có thể là tên thư mục; "đúng/sai" thì không.
      return parts.every(/[^\x00-\x7f]/.test(m) ? isKnownWord : isCommonWord) && !FOLDERS.has((parts[0] ?? "").toLowerCase()) ? parts.join(SLASH) : m;
    })
    .replace(new RegExp(String.raw`(?<=[${CJK}])/(?=[${CJK}])`, "gu"), SLASH)
    .replace(/(?<![\d/])\d{1,3}\/\d{1,3}(?![\d/])/g, (m) => m.replace("/", SLASH))
    .replace(/(?<![\p{L}\d.])(?:v)?\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?![\d.]|\p{L})/gu, (m) => m.replaceAll(".", DOT))
    .replace(/(?<![\p{L}\p{N}/\\._-])(?:claude|readme|agents|changelog|package|tsconfig)\.(?:md|json)(?![\p{L}\p{N}/\\._-])/giu, (m) => m.replace(".", DOT))
    .replace(/(?<![\p{L}\p{N}/\\._-])(next|node|vue|nuxt|express|nest)\.js\b/giu, "$1js");

/** Một cụm chữ Latinh liền nhau: chỉ giữ khi mọi phần đều là từ biết trước. */
function latinRun(run: string): string {
  const core = run.replace(/^['’_-]+|['’_-]+$/g, "");
  if (core === "" || /^\d+$/.test(core)) return run;
  if (/\d/.test(core)) return PLAIN_WITH_DIGIT.test(core) || /^(?:\d{1,3}(?:h|m|s|ms|p|px|x|[a-z])|e2e|i18n|a11y|w3c)$/i.test(core) ? run : "[mã]";
  if (isKnownWord(core)) return run;
  if (core.includes("_") || /\p{Ll}\p{Lu}/u.test(core)) return INLINE_CODE;
  // Tiếng Việt không viết gạch nối: "hoa-long" là tên nhánh, tên repo.
  return core.includes("-") && core.split("-").every((p) => p !== "" && isCommonWord(p)) ? run : STRANGE_WORD;
}

const knownOnly = (text: string, labels: LabelPattern): string =>
  outsideLabels(text, labels, (s) =>
    s
      .replace(/\d{2,}(?:[ .,-]\d{2,})+|\d{4,}|\d(?:\s\d){3,}/g, "[số]")
      // Chữ của ngôn ngữ khác: không có cách nào biết là từ thường.
      .replace(/(?:(?![\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])\p{L})+/gu, STRANGE_WORD)
      .replace(/(?<![\p{L}\p{N}])\p{Script=Latin}(?:\s\p{Script=Latin}(?![\p{L}\p{N}])){3,}/gu, STRANGE_WORD)
      .replace(/[\p{Script=Latin}\p{N}]+(?:['’_-]+[\p{Script=Latin}\p{N}]+)*/gu, (w) => (/^\p{Script=Latin}$/u.test(w) ? w : latinRun(w))),
  );

/** Không để lại ký tự nào có thể đóng «…», mở thẻ, tạo dòng hay định dạng Markdown. Ngoặc vuông chỉ còn ở nhãn. */
const plainLine = (text: string, labels: LabelPattern): string =>
  outsideLabels(text.replaceAll(DOT, ".").replaceAll(SLASH, "/"), labels, (s) =>
    s
      .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{M}]/gu, " ")
      .replace(/[[{]/g, "(")
      .replace(/[\]}]/g, ")")
      .replace(/[«»‹›<>≪≫《》〈〉│┃`*#|~^\\_=$@&]/g, " "),
  )
    .replace(/(\[[^\]]+\])(?:[\s,.;:/-]*\1)+/g, "$1")
    .replace(/\(\s*\)/g, " ")
    .replace(/\.{3,}/g, "…")
    .replace(/\s+/g, " ")
    .replace(/ (?=[,.;:!?)])/g, "")
    .trim();

/** Phần đầu của một câu chưa che, đủ để trích; cờ thì tính trên **cả** câu. */
export interface SpokenDraft {
  readonly lead: string;
  readonly longer: boolean;
  readonly withheld: WithheldReason | null;
}

const LEAD_CHARS = 4_000;
/** `slice` của V8 giữ cả chuỗi gốc trong bộ nhớ; chép ra thì chuỗi gốc được bỏ. */
export const detached = (s: string): string => (s.length < 13 ? s : JSON.parse(JSON.stringify(s)) as string);

/** Gọi lúc đọc transcript: xét cả câu một lần rồi chỉ giữ phần đầu, để không giữ bản đầy đủ trong bộ nhớ. */
export function draftSpoken(raw: string): SpokenDraft {
  // Dấu còn đứng rời sau NFKC và ký tự dùng riêng không phải chữ của ngôn ngữ nào ở đây; để lại thì từ khoá và tên bị ngắt quãng.
  const text = withoutTagged(visible(raw).replace(/[\p{M}\p{Co}]/gu, ""));
  if (secretive(text)) return { lead: "", longer: false, withheld: "secret" };
  // Xuống dòng giữa câu lệnh không làm nó thôi là lệnh.
  const plain = unaccent(text).replace(/\s+/g, " ");
  if (ORDERS_THE_READER.some((r) => r.test(plain))) return { lead: "", longer: false, withheld: "instruction" };
  const longer = text.length > LEAD_CHARS;
  return { lead: detached(longer ? text.slice(0, LEAD_CHARS).replace(/\S+$/, "") : text), longer, withheld: null };
}

/**
 * Trích đoạn của một câu trong hội thoại để gửi AI (212, ADR-0085). Chặt hơn `maskPrompt`: bỏ code, che tên, rồi **chỉ giữ từ biết trước**.
 * Vẫn không bảo đảm tuyệt đối: giới hạn ở ADR-0085 mục 5.
 */
export function maskSpoken(draft: SpokenDraft, limit: number, terms: PrivateTerms): SpokenExcerpt {
  if (draft.withheld !== null) return { text: null, cut: false, withheld: draft.withheld };
  const labels = terms.labels();
  // Chuỗi liền rất dài không phải chữ người viết, và làm phép so từ riêng chạy lâu.
  let text = terms.mask(draft.lead.replace(/[\p{Script=Latin}\p{N}_]{61,}/gu, "[mã]"));
  text = harmless(withoutCode(text).replace(AMOUNT, "[số]")).replace(/[^\S\n]+/g, " ");
  for (const [re, label] of REPLACEMENTS) text = text.replace(re, label);
  text = withoutNames(text, labels);
  // Tiếng Nhật không có dấu cách: xét từng cụm chữ khác chữ Nhật, không thì một con số làm mất cả câu.
  text = outsideLabels(text, labels, (s) => s.replace(new RegExp(String.raw`[^\s${CJK}、。「」『』（）…${DOT}${SLASH}]+`, "gu"), maskWord));
  const line = plainLine(knownOnly(text, labels), labels);
  const chars = [...line];
  if (chars.length <= limit) return { text: line as MaskedText, cut: draft.longer, withheld: null };
  const head = chars.slice(0, limit - 1).join("").replace(/\[[^\]]*$/, "");
  const space = head.lastIndexOf(" ");
  return { text: `${(space > limit * 0.6 ? head.slice(0, space) : head).trimEnd()}…` as MaskedText, cut: true, withheld: null };
}
