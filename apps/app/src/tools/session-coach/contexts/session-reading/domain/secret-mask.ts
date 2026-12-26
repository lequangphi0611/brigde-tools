import type { MaskedText } from "../../../shared/signals/friction-signal.ts";

/**
 * Che trích đoạn prompt (201 AC-7, ADR-0081). Quét theo mẫu nên **không bảo đảm tuyệt đối**: mật khẩu là một từ thường, tên người, tên
 * khách hàng gõ trong câu vẫn còn. Vì vậy: còn từ khoá đáng ngờ thì bỏ cả trích đoạn, và che dư hơn che thiếu.
 */
export const EXCERPT_CHARS = 160;
const SCAN_CHARS = 8_000;

/** Chữ có dấu phải so sau NFKC: dạng tổ hợp và chữ toàn khổ trông giống hệt mà không khớp. */
const SUSPICIOUS =
  /m[ậa]t\s*kh[ẩa]u|m[ậa]t\s*m[ãa]|kh(?:óa|oá|oa)\s*(?:b[íi]\s*m[ậa]t|api|ri[êe]ng\s*t[ưu])|\bmk\b\s*[:=]|passw|passphrase|passcode|\bpwd\b|\bpass\b|\bpin\b|\botp\b|secret|token|api[\s_-]*key|access[\s_-]*key|private[\s_-]*key|credential|bearer|authorization|cookie|-----BEGIN|パスワード|暗証|秘密|トークン|認証情報|(?:API|アクセス)\s*キー/i;

const REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/```[\s\S]*?(?:```|$)/g, " [khối code] "],
  [/\b[a-z][a-z0-9+.-]{1,20}:\/\/\S+/gi, "[url]"],
  [/[^\s@<>()"']+@[^\s@<>()"']+/g, "[email]"],
  [/(?:\\\\|\b[A-Za-z]:[\\/])\S*/g, "[đường dẫn]"],
  // Có gì đó trước dấu gạch chéo, hoặc từ hai đoạn; lệnh `/feature` đứng một mình thì giữ.
  [/[^\s"'`(),\\/]+[\\/][^\s"'`]*/g, "[đường dẫn]"],
  [/\/[^\s/"'`]+\/\S*/g, "[đường dẫn]"],
  [/[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu, "[tên]"],
];

function maskWord(word: string): string {
  if (/^\[(?:khối|code\]|url\]|email\]|đường|dẫn\]|tên\])/.test(word)) return word;
  // `TÊN=giá trị`, `tên:giá trị`: giá trị có thể là bất cứ gì.
  const assigned = /^([^=:]{1,60})(=|:)(\S{3,})$/.exec(word);
  if (assigned !== null) return `${maskCore(assigned[1] ?? "")}${assigned[2]}[giá trị]`;
  return maskCore(word);
}

function maskCore(word: string): string {
  const core = word.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");
  const digits = core.replace(/\D/g, "").length;
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\p{N}]/u].filter((r) => r.test(word)).length;
  if (digits >= 6 && !/\p{L}/u.test(core)) return "[số]";
  if (digits > 0 && /\p{L}/u.test(core) && core.length >= 8) return "[mã]";
  if (classes >= 3 && digits > 0 && word.length >= 6) return "[mã]";
  if (/^[\x21-\x7e]{24,}$/.test(core)) return "[mã]";
  return word;
}

/** `null`: còn nghi có bí mật, không giữ chữ nào. */
export function maskPrompt(raw: string): MaskedText | null {
  const scanned = raw.normalize("NFKC");
  if (SUSPICIOUS.test(scanned)) return null;
  let text = scanned.slice(0, SCAN_CHARS);
  // Cắt giữa một từ thì phần còn lại có thể là nửa khoá mà không mẫu nào nhận ra.
  if (scanned.length > SCAN_CHARS) text = text.replace(/\S+$/, "");
  for (const [re, label] of REPLACEMENTS) text = text.replace(re, label);
  const words = text
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .split(/\s+/)
    .filter((w) => w !== "")
    .map(maskWord);
  const chars = [...words.join(" ")];
  return (chars.length > EXCERPT_CHARS ? `${chars.slice(0, EXCERPT_CHARS - 1).join("")}…` : chars.join("")) as MaskedText;
}
