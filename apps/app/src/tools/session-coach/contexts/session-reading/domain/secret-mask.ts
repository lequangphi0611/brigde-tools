import type { MaskedText } from "../../../shared/signals/friction-signal.ts";
import { ERROR_WORDS } from "./error-words.ts";
import { KNOWN_PROGRAMS } from "./shell-command.ts";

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
