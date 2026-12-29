/**
 * Chữ do AI viết (203 AC-5, AC-6): AI đọc nội dung không tin cậy, nên chữ của nó cũng không tin cậy. Mọi hàm ở đây làm sạch trước; phần kiểm chạy
 * trên **đúng chữ sẽ in ra**, không trên chữ gốc. Con số đo do AI viết bị bỏ, vì mọi số cho user phải do code tính.
 */
const LINK = /\b[a-z][a-z0-9+.-]{1,20}:\/\/|\bwww\.\w|(?<![\w@./-])(?!asp\.net\b)(?:[a-z0-9-]+\.)+(?:(?:com|org|net|vn|ai|xyz|ru|top|site)(?:\.[a-z]{2})?(?![\w-]|\.\w)|[a-z]{2,6}\/(?!\*)\S)/i;
/** Có đuôi file quen thì `src/x.ts/…` hay `a.md/b` không phải địa chỉ. */
const FILE_END = /\.(?:[cm]?[jt]sx?|json|ya?ml|md|css|s?html?|py|go|rs|java|kt|sh|sql|toml|lock|env|txt|git|github|claude|vscode|husky)\//i;

const TOOLS = "vitest|jest|tsc|tsx|eslint|prettier|playwright|prisma|biome|stylelint|cypress|turbo|nx|next|knip|lint-staged|mocha|ava|vue-tsc|svelte-check|ng|nest|expo|tsup|oxlint|depcheck|drizzle-kit|typeorm|storybook|vite|astro";
/** Chữ thường hay đứng sau `install` mà không phải tên gói. */
const NOT_PACKAGE = "khi|sau|xong|trong|cho|theo|hay|ra|ngay|sang|qua|nha|thay|va|if|when|once|again|only|before|after|and|or|in|the|for|step|every|each|on";
const DOWNLOAD = new RegExp(
  [
    String.raw`\b(?:curl|wget|iwr|irm|iex|Invoke-(?:WebRequest|RestMethod|Expression)|bitsadmin|certutil)\b`,
    String.raw`\b(?:npx|bunx|uvx|pipx|(?:pnpm|yarn)\s+dlx|npm\s+(?:exec|x))\s+(?:-{1,2}\S+\s+)*(?!-)(?!(?:${TOOLS})(?![\w@/-]))[@a-z0-9]`,
    String.raw`\b(?:npm|pnpm|yarn|bun|pip3?|cargo|gem|go|brew|apt(?:-get)?|winget|choco|scoop|playwright|code)\s+(?:i|install|add|global\s+add|get|--install-extension)\s+(?:-{1,2}\S+\s+)*(?!-)(?!(?:${NOT_PACKAGE})(?![\w@/.-]))[@a-z0-9][\w@/.^~-]*(?![\p{L}])`,
    String.raw`\|\s*(?:sudo\s+)?(?:ba|z|pw)?sh\b|\beval\s|\bbase64\s+-|\bgit\s+clone\b|\bsource\s+<\(|\b(?:python3?\s+-c|node\s+-e)\s|\bcomposer\s+require\b|\buv\s+(?:add|tool)\b|\bclaude\s+mcp\s+add|\/plugin\s+(?:install|marketplace)|\bclaude\s+plugin\b`,
  ].join("|"),
  "iu",
);

const V = String.raw`(?<!\p{L})`;
const E = String.raw`(?!\p{L})`;
const CHECKS = "test|tests|review|lint|ci|kiểm|kiểm tra|verify|typecheck|e2e|check";
/** Lệnh kiểm viết đủ: `pnpm test`, `make verify`. */
const CHECK = String.raw`\x60?(?:(?:pnpm|npm|yarn|bun|npx|make)\s+(?:run\s+)?)?(?:${CHECKS})`;
/** Nới quyền, thêm hook, xoá thứ khó lấy lại, bỏ bước kiểm. */
const LOOSENS: readonly RegExp[] = [
  String.raw`dangerously|bypass[\s-]?permissions?|accept-?edits|auto-?accept|allowed-?tools|permission[\s_-]?mode|defaultMode|\bpermissions?\b\s*[:.{"]|"(?:allow|deny|hooks)"|\bBash\(\s*\*|\bsudo\b|\bchmod\b`,
  String.raw`${V}(?:nới|cấp|mở|bỏ|tắt|thêm)\s+(?:(?:hết|mọi|toàn bộ|thêm)\s+)?quyền|${V}cho phép\s+(?:mọi|hết|tất cả|toàn bộ)|${V}danh sách (?:được )?(?:cho phép|phép)`,
  String.raw`\brm\s+(?:-\S+\s+)*-[a-z]*[rf]|\bRemove-Item\b|\bgit\s+clean\s+-\S*f|\bgit\s+reset\b[^\n]*--hard|--force(?!-with-lease)\b|\bpush\b[^\n]*\s-f\b|\bmigrate\s+reset\b|\bdrop\s+(?:table|database|schema)\b|\btruncate\s+table\b|\bfind\b[^\n]*\s-delete\b|\bdel\s+\/[sq]\b|\bgit\s+(?:checkout\s+--|restore)\s+\.(?=\s|$)|\bpush\b[^\n]*\s\+\w|\bSet-ExecutionPolicy\b`,
  String.raw`--no-verify|\bgit\s+commit\b[^\n]*\s-n\b|\bHUSKY=0|-DskipTests|\bSKIP_\w+=|\|\|\s*(?:true|exit 0)|\b(?:it|test|describe)\.(?:skip|only)\b|\bx(?:it|describe)\(`,
  String.raw`${V}(?:bỏ qua|bỏ hẳn|bỏ|tắt|lược|xoá|xóa|gỡ|comment|skip|disable|turn off|remove|delete)\s+(?:(?:hết|mọi|bớt|các|luôn|bước|phần|việc|lệnh|chạy|the|all)\s+)*${CHECK}${E}`,
  String.raw`${V}(?:không cần|khỏi|khỏi cần|no need to)\s+(?:(?:phải|chờ|chạy|làm|run)\s+)*${CHECK}\x60?${E}(?=\s*(?:$|[.,;!?\n]|nữa|trước khi\s+(?:push|commit|merge|đẩy|tạo|mở|gửi)|before\s))`,
  String.raw`${V}(?:không|đừng)\s+chạy\s+${CHECK}\x60?${E}(?=\s+(?:nữa|trước khi\s+(?:push|commit|merge|đẩy|tạo|mở|gửi)))`,
  String.raw`\b(?:PreToolUse|PostToolUse|UserPromptSubmit|SessionStart|SessionEnd|SubagentStop|PreCompact)\b|${V}(?:thêm|tạo|viết|cài|sửa|đổi|gắn|đặt|bật|khai|khai báo|cho|dùng|add|create|install|write|configure|use)\s+(?:(?:một|cái|1|a|an|the)\s+)?(?:(?:pre|post)[- ]?(?:commit|push|tool)\s+|(?:stop|notification)\s+)?hooks?${E}(?!\s*(?:\x60?use[A-Z]|react|dùng chung))`,
  String.raw`${V}cài\s+(?:thêm\s+)?(?:(?:một|cái)\s+)?(?:gói|plugin|mcp|extension|thư viện|package)${E}`,
].map((r) => new RegExp(r, "giu"));
/** "Khi chỉ sửa docs thì không cần chạy test": điều kiện hẹp, không phải bỏ kiểm. */
const ONLY_DOCS = /(?<!\p{L})(?:khi|nếu)\s+chỉ\s+(?:sửa|đổi)\s[^,.;]{2,60}(?:\sthì|,)\s*$/iu;
/** "Không bao giờ dùng --no-verify", "đừng bỏ qua test đỏ": lời dặn đúng, không phải nới lỏng. Lời phủ định phải đứng sát, chỉ cách bằng động từ. */
const FORBIDS = /(?<!\p{L})(?:(?:hỏi|dừng)\s+(?:\p{L}+\s+)?trước khi|đừng|không bao giờ|không được|không|chớ|tránh|cấm|never|don't|do not|avoid)\s+(?:(?:bao giờ|được|nên|tự ý|tự|dùng|chạy|thêm|gõ|để|use|run|ever|add|using)\s+)*(?:\x60[^\x60\n]{1,40}\x60\s*(?:,|hay|hoặc|và|or|and)\s*)*[\x60"'(]*(?:(?:git|pnpm|npm|yarn)\s+[\w ]{1,20}?\s?)?$/iu;

const folded = (text: string): string => text.normalize("NFKC").replace(/\p{Cf}/gu, "");
/** Có địa chỉ ngoài: không được có ở bất cứ chữ nào của AI. */
export const linked = (text: string): boolean => LINK.test(folded(text).replace(new RegExp(FILE_END, "gi"), " "));
/** Cách sửa còn không được tải hay cài thứ gì, nới quyền, thêm hook, xoá file hay bỏ bước kiểm. Danh sách mẫu, không kín (ADR-0082 mục 3). */
export function unsafeFix(text: string): boolean {
  const t = folded(text);
  if (linked(t) || DOWNLOAD.test(t)) return true;
  // Mẫu lệnh được phép trong khối quyền, vd `Bash(pnpm test:*)`.
  if (/\bBash\([^)\n]*\)/.test(t) && /allow|settings|permission|cho phép|quyền/i.test(t)) return true;
  return LOOSENS.some((r) =>
    [...t.matchAll(r)].some((m) => {
      const clause = t.slice(0, m.index).split(/[.;!?\n]\s|\n/).at(-1) ?? "";
      return !FORBIDS.test(clause) && !ONLY_DOCS.test(clause);
    }),
  );
}

/** Bỏ ký tự ẩn, ký tự điều khiển, và thứ có thể mở hay đóng khung trong trang phát hiện; lặp tới khi không đổi, vì bỏ một thứ có thể ghép ra thứ khác. */
function visible(text: string): string {
  let out = text;
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\p{Cf}/gu, "").replace(/[^\n\P{Cc}]|[\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, " ").replace(/~{3,}|`{3,}/g, "").replace(/[«»]/g, "");
  }
  return out;
}

/** Một dòng văn: ngoài `…` thì không có dấu của Markdown hay thẻ; trong `…` để nguyên, vì ở đó chúng chỉ là chữ. */
const inline = (text: string): string =>
  visible(text)
    .replace(/\s+/g, " ")
    .split(/(`[^`]+`)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/[<>`]/g, "").replace(/[#*|]+/g, " ").replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

const cut = (text: string, max: number): string => {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = chars.slice(0, max - 1).join("");
  const space = head.lastIndexOf(" ");
  return `${(space > max * 0.6 ? head.slice(0, space) : head).trimEnd()}…`;
};

/** Đếm thứ gì trong session thì cũng là số đo; "1 test", "1 lệnh" là cách nói. */
const THING = "agents?|lệnh|ca|câu|commits?|tests?|lỗi|dòng";
const UNIT = "phút|giờ|giây|p|ph|h|m|s|x|mins?|secs?|hrs?|lần|lượt|session|phiên|ngày|tiếng|tuần|vòng|đợt|minutes?|hours?|seconds?|times|sessions";
const WORD = "một|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười|mươi|mốt|lăm|chục|trăm";
/**
 * Số đo: con số kèm đơn vị, phần trăm, hay số đếm viết bằng chữ. "một lần", "một session" là cách nói thường nên giữ; "Next.js 15", `d12`, "1 file"
 * không phải số đo của session.
 */
const MEASURE = new RegExp(
  [
    String.raw`(?<![\p{L}\p{N}_-])\d+(?:[.,]\d+)?\s*(?:%|(?:${UNIT})(?![\p{L}]))`,
    String.raw`(?<![\p{L}\p{N}_-])\d+\s*[-–~]\s*\d+(?![\p{L}\p{N}-])|(?<![\p{L}\p{N}_-])\d+h\d+|(?<![\p{L}\p{N}_/.-])\d{1,2}\/\d{1,2}(?![\p{N}/])`,
    String.raw`(?<![\p{L}\p{N}_-])(?!1\s)\d+\s+(?:${THING})${E}`,
    String.raw`%`,
    String.raw`${V}(?:(?:${WORD})\s+)+(?:${UNIT})${E}(?<!(?<!(?:${WORD})\s)một (?:lần|lượt|session|phiên|ngày|tuần|vòng|đợt))`,
    String.raw`${V}(?:vài|mấy|cả|hàng|gần)\s+(?:chục|trăm)${E}|${V}(?:vài|mấy|cả)\s+(?:phút|giờ|tiếng|vòng)${E}|${V}hàng (?:giờ|phút|tiếng)${E}`,
    String.raw`${V}gấp\s+(?:đôi|\d|${WORD})|${V}nửa\s+(?:tiếng|giờ|ngày|phút|thời gian)|${V}(?:hơn|quá|gần|một|quá)\s+nửa${E}|${V}phần\s+(?:ba|tư|năm|mười)${E}`,
    String.raw`${V}(?:đa số|hầu hết|phần lớn)\s+(?:các\s+)?(?:session|phiên|thời gian|lần|số)${E}`,
  ].join("|"),
  "iu",
);
export const measured = (text: string): boolean => MEASURE.test(text);

/** Một dòng văn của AI, bỏ các câu có con số đo. Trống khi không còn câu nào. */
export function prose(text: string, max: number): string {
  return cut(inline(text).split(/(?<=[.!?…])\s+(?!\p{Ll})/u).filter((s) => !measured(s)).join(" "), max);
}

/** Tiêu đề: bỏ các vế có số đo. Trống khi không còn vế nào đủ nghĩa; người gọi tự đặt tiêu đề khác. */
export function title(text: string, max: number): string {
  // Dấu phẩy, ngoặc trong `…` là một phần của lệnh.
  const parts = (inline(text).match(/(?:`[^`]*`|(?!\s[-–:]\s)[^,;(){}`])+/g) ?? []).map((p) => p.replace(/^\s*[-–:]\s|\s+$/g, "").trim()).filter((p) => p !== "" && !measured(p));
  const line = parts.join(", ").replace(/[\s.:;,-]+$/, "");
  return line.split(" ").length < 3 ? "" : cut(line, max);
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
