import { KNOWN_PROGRAMS } from "./shell-command.ts";
import { isCommonWord, isKnownWord } from "./known-words.ts";
import { CODE_BLOCK, INLINE_CODE } from "./labels.ts";

/**
 * Bỏ code khỏi câu người gõ, câu Claude nói, lời giao việc (212 AC-2). Người ta hay dán code, log, diff mà không đặt trong khối ```; nhận
 * bằng hình dạng từng dòng nên không trọn vẹn, và nghiêng về bỏ dư.
 */

const STATEMENT = /^(?:const|function|interface|enum|def|namespace|func|struct|impl|elif|sudo)\b.*[{}()=;:<>"'$/]/;
const MAYBE_STATEMENT = /^(?:import|export|let|var|public|private|protected|static|async|await|package|using|fn|fun|val|override|abstract|final|throw|yield|echo|require|module|print|console|return|if|else|for|while|switch|case|try|catch|do|class|type|from|use|object|with|select|insert|update|delete|create|alter|drop|where|order|group|having|join|left|inner|values|set)\b/i;
const CODE_SIGN = /=>|\bfrom\s+['"]|^(?:import|echo|require)\s+['"]|^\w+\s+\w+\s*:\s*\w+\s*=|[=!]==?|&&|\|\||[;{}]\s*$|\w\([^)\s]*[)"']|::|->|<\w+>|\*\s+from\b|=\s*['"\d]/i;
const SQL = /^(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WHERE|FROM|JOIN|LEFT JOIN|INNER JOIN|GROUP BY|ORDER BY|VALUES|GRANT|TRUNCATE)\b/;
const SQL_PAIR = /^(?:select\b.+\bfrom|insert\s+into|update\s+\S+\s+set|delete\s+from|alter\s+table|drop\s+table|create\s+table)\b/i;
const LOG = /^(?:[A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d |[0-9a-f]{7,40}\s|\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:|\[?\d\d:\d\d:\d\d|\[?(?:INFO|WARN|WARNING|ERROR|DEBUG|TRACE|FATAL)\b[\]: ]|npm ERR!|error TS\d|error\[|at \S+ ?\(|at \S+:\d+|File "|Traceback|Caused by:|Exception in|Exit code|\S+(?:Error|Exception):)/;
const MARKS = /^(?:[$%❯➜] |>>> |\.\.\. |PS [A-Z]:|@@|\+\+\+ |--- |diff --git|index [0-9a-f]{6}|\/\/|\/\*|\*\/|<!--|#!|#include|--\s|[{}()[\]];?,?$|[+-](?:\s{2,}|\s*[\w@#"'<.]*[({=;:<]))/;
const BULLET = /^\s*(?:[-*+•]|\d{1,3}[.)])\s+/;
/** Khoá viết thường hoặc viết hoa cả từ như biến môi trường; "Trạng thái: xong" là câu. */
const PAIR = /^\s*["']?(?:[a-z_$][\w.$/-]{0,60}|[A-Z][A-Z0-9_]{1,60})["']?\s*[:=]\s*\S.*$/;

/** Mọi từ đều là từ biết trước, và có ít nhất hai từ: người viết chứ không phải máy in ra. */
function prose(line: string): boolean {
  const words = line.replace(/\[[\p{L}-]{1,12}(?:-\d{1,3})?\]/gu, " ").match(/[\p{L}]+(?:['’-]\p{L}+)*/gu) ?? [];
  const known = words.filter((w) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w) || isKnownWord(w) || w.split("-").every(isKnownWord)).length;
  return words.length >= 2 && known >= words.length * 0.8;
}

function looksLikeCode(line: string): boolean {
  const bullet = BULLET.exec(line)?.[0] ?? "";
  const t = line.slice(bullet.length).trim();
  if (t === "") return false;
  if (bullet === "" && /^(?: {4,}|\t)/.test(line)) return true;
  if (/^\|.*\|/.test(t) || (t.match(/\t/g)?.length ?? 0) >= 2 || (t.match(/\S {3,}(?=\S)/g)?.length ?? 0) >= 2) return true;
  if (MARKS.test(bullet === "" ? t : line.trim()) || LOG.test(t) || STATEMENT.test(t) || SQL.test(t) || SQL_PAIR.test(t)) return true;
  if (MAYBE_STATEMENT.test(t) && CODE_SIGN.test(t)) return true;
  if (KNOWN_PROGRAMS.has(t.split(" ", 1)[0] ?? "") && /\s--?[A-Za-z]|&&|\s\|\s/.test(t)) return true;
  if (/:\s*(?:string|number|boolean|void|any|int|float|bool)(?:\[\])?\s*[;,=]/.test(t)) return true;
  if (/[;{}]$/.test(t) || /^<\/?\w[^>]*>/.test(t)) return true;
  if (/^[^,\s][^,]*(?:,[^,\s][^,]*){2,}$/.test(t)) return true;
  // Nhãn che của lần trước không phải dấu của code.
  // Ngoặc và nháy quanh từ thường là dấu câu.
  if (!/[{};=<>\\|&$@^~+_`]|\p{L}\(|['"]\s?:/u.test(t) && prose(t)) return false;
  const solid = t.replace(/\[[\p{L}-]{1,12}\]/gu, "xx").replace(/\s/g, "");
  return solid.length >= 8 && (solid.match(/[{}()[\];=<>|&$\\@^~+*/_"'`]/g)?.length ?? 0) / solid.length > 0.15;
}

/** Bỏ `<thẻ>…</thẻ>`. Làm trên cả câu, trước khi cắt phần đầu: khối máy chèn vào có thể dài hơn phần được giữ. Quét một lượt, không chạy lùi. */
export function withoutTagged(text: string): string {
  const open = /<([A-Za-z][\w-]{0,60})\b[^<>]{0,500}>/g;
  const unclosed = new Set<string>();
  let [out, last] = ["", 0];
  for (let m = open.exec(text); m !== null; m = open.exec(text)) {
    const tag = m[1] as string;
    if (unclosed.has(tag)) continue;
    const close = text.indexOf(`</${tag}`, open.lastIndex);
    if (close < 0) {
      unclosed.add(tag);
      continue;
    }
    const end = text.indexOf(">", close);
    out += `${text.slice(last, m.index)}\n${CODE_BLOCK}\n`;
    last = end < 0 ? text.length : end + 1;
    open.lastIndex = last;
  }
  return out + text.slice(last);
}

const separators = (line: string): string => `${line.split("\t").length}|${line.split("|").length}|${line.split(",").length}`;
/** Hai dòng liền nhau có cùng số cột, ô nào cũng ngắn: bảng dán từ nơi khác, kể cả khi có dấu cách sau dấu phẩy. */
function sameTable(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined || separators(a) !== separators(b)) return false;
  const cells = a.split(/[\t|,]/);
  return (/[\t|]/.test(a) ? cells.length >= 2 : cells.length >= 3) && [...cells, ...b.split(/[\t|,]/)].every((c) => c.trim().split(/\s+/).length <= 4);
}

/** `pnpm test`, `make verify`: tên lệnh trong danh sách biết trước thì giữ, như nhãn lệnh. */
function inlineCode(content: string): string {
  const parts = content.trim().split(/\s+/);
  const known = parts.length <= 3 && KNOWN_PROGRAMS.has(parts[0] ?? "") && parts.every((w) => /^[a-z][a-z-]*$/.test(w) && isCommonWord(w));
  return known ? parts.join(" ") : INLINE_CODE;
}

/** Trả chữ còn lại, giữ xuống dòng. Đầu vào đã qua NFKC và bỏ ký tự vô hình. */
export function withoutCode(text: string): string {
  const blocks = text
    .replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, `\n${CODE_BLOCK}\n`)
    .replace(/(``?)([^`\n]{1,2000}?)\1/g, (_m, _q, content: string) => ` ${inlineCode(content)} `)
    .replace(/\[([^\]\n]{1,300})\]\((?:[^()\n]|\([^()\n]*\)){1,2000}\)/g, "$1");
  const lines = blocks.replace(/\*\*([^*\n]{1,500})\*\*/g, "$1").replace(/(?<![\w_])__([^_\n]*\s[^_\n]*)__(?!\w)/g, "$1").split("\n");
  const code = lines.map((l) => l.trim() === CODE_BLOCK || looksLikeCode(l));
  // Hai dòng `tên: giá trị` trở lên đứng liền nhau là cấu hình; một dòng thì có thể là câu.
  const pair = lines.map((l) => PAIR.test(l) && !BULLET.test(l));
  for (let i = 0; i < lines.length; i++) if (pair[i] === true && (pair[i - 1] === true || pair[i + 1] === true)) code[i] = true;
  for (let i = 0; i < lines.length; i++) if (sameTable(lines[i], lines[i - 1]) || sameTable(lines[i], lines[i + 1])) code[i] = true;
  // Dòng nằm giữa hai dòng code, kể cả cách một dòng trống, là một phần của đoạn dán, trừ khi rõ là một câu.
  const sentence = (l: string): boolean => (l.match(/\p{L}+/gu)?.length ?? 0) >= 5 && !/[{}();=<>\\|&$@^~+_`/:]/.test(l) && prose(l);
  const near = (i: number, step: number): boolean => code[i + step] === true || (lines[i + step]?.trim() === "" && code[i + 2 * step] === true);
  const inside = lines.map((l, i) => code[i] === true || (l.trim() !== "" && near(i, -1) && near(i, 1) && !sentence(l)));
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (inside[i] !== true) out.push(l.replace(BULLET, "").replace(/^\s*(?:#{1,6}|>)\s+/, ""));
    else if (out.filter((x) => x.trim() !== "").at(-1) !== CODE_BLOCK) out.push(CODE_BLOCK);
  });
  return out.join("\n");
}
