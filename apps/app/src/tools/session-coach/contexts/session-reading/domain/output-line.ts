/**
 * Chọn một dòng nói lên lỗi trong output chưa phân loại được, chỉ để hiện trong file mẫu trên máy người dùng (201 AC-14). Vẫn là chữ thô:
 * phải qua `maskOutputLine` trước khi giữ lại.
 */
export interface TellingLine {
  readonly line: string;
  /** Vài dòng quanh nó: từ khoá bí mật có thể nằm ở dòng trên, giá trị ở dòng dưới. */
  readonly around: string;
}

const EDGE_CHARS = 4_000;
const MAX_LINE_CHARS = 400;
const NEAR = 2;
const SAYS_ERROR = /\b(?:error|fatal|failed|failure|cannot|can't|could not|couldn't|unable|invalid|denied|refused|exception|panic|unknown|unexpected|unrecognized|missing|not found|no such|conflict|rejected|abort(?:ed)?)\b/i;
/** Dòng khung của stack trace, dòng chỉ có dấu: không nói gì về lỗi. */
const NOISE = /^(?:at |File "|\^|~|\||\d+ \||[-=*_#.\s]+$)/;
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
export const withoutColors = (text: string): string => text.replace(ANSI, "");

/** `null`: lệnh không in gì. */
export function tellingLine(output: string): TellingLine | null {
  const text = output.length <= EDGE_CHARS * 2 ? output : `${output.slice(0, EDGE_CHARS)}\n${output.slice(-EDGE_CHARS)}`;
  const lines = withoutColors(text).split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return null;
  const useful = lines.map((l, i) => ({ l, i })).filter(({ l }) => !NOISE.test(l.trimStart()));
  const picked = useful.find(({ l }) => SAYS_ERROR.test(l.slice(0, MAX_LINE_CHARS))) ?? useful.at(-1) ?? { l: lines[0] ?? "", i: 0 };
  return { line: picked.l.trim().slice(0, MAX_LINE_CHARS), around: lines.slice(Math.max(0, picked.i - NEAR), picked.i + NEAR + 1).join("\n") };
}
