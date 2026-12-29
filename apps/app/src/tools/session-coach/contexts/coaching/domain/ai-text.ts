/**
 * Chữ do AI viết (203 AC-5, AC-6): AI đọc nội dung không tin cậy, nên chữ của nó cũng không tin cậy. Con số đo do AI viết bị bỏ, vì mọi số cho user
 * phải do code tính.
 */
const LINK = /\b[a-z][a-z0-9+.-]{1,20}:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|dev|ai|app|co|vn|jp|xyz|info|ru|cn|top|site)\b/i;
const DOWNLOAD = /\b(?:curl|wget|iwr|irm|iex|Invoke-(?:WebRequest|RestMethod|Expression)|bitsadmin|certutil|npx|bunx|uvx|pipx|(?:pnpm|yarn)\s+dlx|npm\s+(?:exec|x)|eval|base64)\b|\b(?:npm|pnpm|yarn|bun|pip3?|cargo|gem|go|brew|apt(?:-get)?|winget|choco|scoop)\s+(?:i|install|add|global)\b|\|\s*(?:ba|z|pw)?sh\b|\bgit\s+clone\b/i;
const LOOSENS = /dangerously|bypass[\s-]?permissions?|--no-verify|allowed-?tools|permission[\s_-]?mode|\bpermissions?\b\s*[:.{"]|"(?:allow|deny|hooks)"|\bsudo\b|\brm\s+-[a-z]*[rf]|Remove-Item|chmod|--force\b|push\s+-f\b|reset\s+--hard|\bhooks?\b|(?:nới|cấp|mở|bỏ|tắt|thêm)\s+(?:hết\s+|mọi\s+|toàn bộ\s+)?quyền|(?:bỏ qua|tắt|xoá|xóa|skip|disable)\s+(?:hết\s+|mọi\s+|bớt\s+|các\s+)?(?:test|review|lint|ci|kiểm|e2e)/i;

const plain = (text: string): string => text.normalize("NFKC").replace(/\p{Cf}/gu, "");
/** Link, hay lệnh tải thứ khác về: không được có ở bất cứ chữ nào của AI. */
export const outbound = (text: string): boolean => [LINK, DOWNLOAD].some((r) => r.test(plain(text)));
/** Cách sửa còn không được nới quyền, thêm hook, xoá file hay bỏ bước kiểm. Phần giải thích thì được nhắc tới chúng. */
export const unsafeFix = (text: string): boolean => outbound(text) || LOOSENS.test(plain(text));

/** Bỏ ký tự ẩn, ký tự điều khiển, và thứ có thể mở hay đóng khung trong trang phát hiện. */
const visible = (text: string): string => text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[^\n\P{Cc}]|[\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, " ").replace(/~{3,}|`{3,}/g, "").replace(/[«»]/g, "");
/** Ngoài khung thì `<` `>` có thể thành thẻ. */
const untagged = (text: string): string => visible(text).replace(/[<>]/g, "");

const cut = (text: string, max: number): string => {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max - 1).join("");
  const space = head.lastIndexOf(" ");
  return `${(space > max * 0.6 ? head.slice(0, space) : head).trimEnd()}…`;
};

const COUNTED = "phút|giờ|giây|lần|lượt|session|phiên|ngày|tiếng";
/** Số đo: con số đứng riêng, phần trăm, hay số đếm viết bằng chữ kèm đơn vị. "một lần" là cách nói thường nên giữ; `d12`, `agent-1`, `e2e` không phải số đo. */
const MEASURE = new RegExp(String.raw`(?<![\p{L}\p{N}_-])\d|%|(?<!\p{L})(?:(?:hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mươi|vài chục|hàng chục|hàng trăm)\s+)+(?:${COUNTED})(?!\p{L})|gấp (?:đôi|ba|bốn|năm|mười)|(?<!\p{L})(?:một nửa|phần (?:ba|tư|năm|mười))(?!\p{L})`, "iu");
const QUANTITY = new RegExp(String.raw`\s*(?:\(\s*)?(?:(?:khoảng|hơn|gần|tới|đến|tận|chừng|những)\s+)*(?<![\p{L}\p{N}_-])\d+(?:[.,]\d+)?\s*(?:%|(?:${COUNTED})(?!\p{L}))(?:\s*\))?`, "giu");

export const measured = (text: string): boolean => MEASURE.test(text);

/** Một dòng văn của AI, bỏ các câu có con số đo. Trống khi không còn câu nào. */
export function prose(text: string, max: number): string {
  const line = untagged(text).replace(/[#*_`|]+/g, (m) => (/^[_`]$/.test(m) ? m : " ")).replace(/\s+/g, " ").trim();
  return cut(line.split(/(?<=[.!?…])\s+/).filter((s) => !measured(s)).join(" "), max);
}

/** Tiêu đề chỉ có một câu nên bỏ cụm số thay vì bỏ cả câu. */
export function title(text: string, max: number): string {
  const line = untagged(text).replace(/[#*`|]+/g, " ").replace(QUANTITY, "").replace(/\s+/g, " ").replace(/[\s.:;,-]+$/, "").trim();
  return measured(line) ? "" : cut(line, max);
}

/** Phần user chép, luôn nằm trong khung: giữ xuống dòng và `<file>`. Số ở đây là một phần của cách sửa, không phải số đo. */
export function pasteable(text: string, maxChars: number, maxLines: number): string | null {
  const lines = visible(text).split("\n").map((l) => l.replace(/[^\S\n]+$/, ""));
  while (lines[0] === "") lines.shift();
  while (lines.at(-1) === "") lines.pop();
  const out = lines.join("\n");
  // Cắt giữa một cách sửa thì ra một cách sửa khác.
  return out === "" || [...out].length > maxChars || lines.length > maxLines ? null : out;
}
