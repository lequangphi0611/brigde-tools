/** Tách tên việc thành đoạn chữ và đoạn link lúc hiện (146), không lưu gì. Thuần. */
export interface TitlePart {
  readonly text: string;
  readonly link: boolean;
}

/** Cùng quy ước `protected-spans.ts`: dừng ở khoảng trắng, `<`, `>`, `"` hay ký tự ngoài ASCII (chữ Nhật liền sau không dính vào). */
const URL_CANDIDATE = /https?:\/\/[!#-;=?-~]+/gi;
const PAIRS: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };
const TRAILING = new Set([".", ",", ";", ":", "!", "?", "'", "`"]);

const countOf = (text: string, char: string): number => text.split(char).length - 1;

/** Bỏ dấu câu cuối; ngoặc đóng chỉ giữ khi trong URL có ngoặc mở tương ứng. */
function trimUrl(candidate: string): string {
  let url = candidate;
  for (;;) {
    const last = url.slice(-1);
    const open = PAIRS[last];
    if (!TRAILING.has(last) && (open === undefined || countOf(url, open) >= countOf(url, last))) return url;
    url = url.slice(0, -1);
  }
}

function linkable(url: string): boolean {
  // `new URL` chấp nhận "https:///x" (thành host "x"): phải có chữ ngay sau "//".
  if (!/^https?:\/\/[^/?#]/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.username === "" && parsed.password === "";
  } catch {
    return false;
  }
}

export function linkParts(title: string): TitlePart[] {
  const parts: TitlePart[] = [];
  let done = 0;
  for (const match of title.matchAll(URL_CANDIDATE)) {
    const url = trimUrl(match[0]);
    if (!linkable(url)) continue;
    if (match.index > done) parts.push({ text: title.slice(done, match.index), link: false });
    parts.push({ text: url, link: true });
    done = match.index + url.length;
  }
  if (done < title.length || parts.length === 0) parts.push({ text: title.slice(done), link: false });
  return parts;
}
