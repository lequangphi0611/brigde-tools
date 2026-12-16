/**
 * Mention `@login` trong nội dung issue (105, D-4, ADR-0050): nguồn tự bật Quan tâm. Hàm thuần.
 *
 * Quy tắc: `@` đứng đầu văn bản hoặc sau ký tự không phải chữ/số ASCII, `_` hay `` ` `` (loại email `a@b.c`), rồi login theo
 * cú pháp GitHub login của 104 (`[A-Za-z0-9]`, giữa có `-`/`_`, không `--`, 1–39 ký tự). Login là cả đoạn ký tự login liền
 * sau `@`; đoạn không hợp lệ (vd 40 ký tự, `-x`) không phải mention. Bỏ `@org/team` (login theo sau là `/`), mention trong
 * code block rào (```` ``` ```` hoặc `~~~`, kể cả chưa đóng tới hết văn bản; dòng ```` ``` ```` có `` ` `` phía sau trên cùng dòng
 * không mở rào vì info string của rào backtick không chứa `` ` ``, theo CommonMark), code thụt 4 dấu cách, inline code và HTML
 * comment `<!-- … -->` (kể cả nhiều dòng; GitHub không báo mention trong đó, mẫu issue hay dùng). Giữ mention trong trích dẫn, link, bảng. Kết quả là khoá chữ thường, không trùng, theo thứ tự xuất hiện.
 */

const LOGIN_CHAR = /[A-Za-z0-9_-]/;
const LOGIN_SHAPE = /^[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?$/;
const LOGIN_MAX = 39;
/** Ký tự đứng trước `@` làm `@` không phải mention (email, từ dính liền, inline code chưa đóng). */
const BLOCKS_MENTION = /[A-Za-z0-9_`]/;

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const INDENTED_CODE = /^(?: {4}|\t)/;

function isValidLogin(login: string): boolean {
  return login.length >= 1 && login.length <= LOGIN_MAX && LOGIN_SHAPE.test(login) && !login.includes("--");
}

/** Bỏ dòng thuộc code block rào và code thụt (CommonMark rút gọn); dòng bị bỏ thành dòng rỗng. */
function withoutCodeBlocks(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let fence: { char: string; length: number } | null = null;
  let previousBlank = true;
  let inIndented = false;
  for (const line of lines) {
    if (fence !== null) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length) fence = null;
      out.push("");
      previousBlank = false;
      inIndented = false;
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    // Rào backtick: info string không được chứa `` ` `` (vd "```npm run build``` lỗi" là inline code).
    if (open && !(open[1]![0] === "`" && open[2]!.includes("`"))) {
      fence = { char: open[1]![0]!, length: open[1]!.length };
      out.push("");
      previousBlank = false;
      inIndented = false;
      continue;
    }
    const blank = line.trim() === "";
    // Code thụt không ngắt được đoạn văn: chỉ bắt đầu sau dòng trống (hoặc đầu văn bản) và kéo dài khi còn thụt.
    if (!blank && INDENTED_CODE.test(line) && (previousBlank || inIndented)) {
      out.push("");
      inIndented = true;
      previousBlank = false;
      continue;
    }
    if (!blank) inIndented = false;
    out.push(line);
    previousBlank = blank;
  }
  return out.join("\n");
}

/** Thay HTML comment đã đóng (kể cả nhiều dòng) bằng khoảng trắng, giữ xuống dòng; `<!--` không đóng giữ nguyên. */
function withoutHtmlComments(text: string): string {
  return text.replace(HTML_COMMENT, (comment) => comment.replace(/[^\n]/g, " "));
}

/** Thay inline code (đoạn rào bằng n dấu `` ` `` đóng bằng đúng n dấu) bằng khoảng trắng; dấu `` ` `` không đóng giữ nguyên. */
function withoutInlineCode(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "`") {
      out += text[i];
      i += 1;
      continue;
    }
    let n = 0;
    while (text[i + n] === "`") n += 1;
    const run = "`".repeat(n);
    let search = i + n;
    let close = -1;
    while (search < text.length) {
      const at = text.indexOf(run, search);
      if (at === -1) break;
      let len = 0;
      while (text[at + len] === "`") len += 1;
      if (len === n) {
        close = at;
        break;
      }
      search = at + len;
    }
    if (close === -1) {
      out += run;
      i += n;
    } else {
      out += " ".repeat(close + n - i);
      i = close + n;
    }
  }
  return out;
}

/** Khoá chữ thường của các login được `@` trong `markdown` (body hoặc comment). */
export function mentionedLoginKeys(markdown: string): readonly string[] {
  const text = withoutInlineCode(withoutHtmlComments(withoutCodeBlocks(markdown)));
  const keys: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== "@") continue;
    if (i > 0 && BLOCKS_MENTION.test(text[i - 1]!)) continue;
    let end = i + 1;
    while (end < text.length && LOGIN_CHAR.test(text[end]!)) end += 1;
    const login = text.slice(i + 1, end);
    if (text[end] === "/") continue; // @org/team
    if (!isValidLogin(login)) continue;
    const key = login.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}
