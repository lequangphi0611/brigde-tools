import { dirname, join } from "node:path";

/** Tiền tố đường dẫn gốc repo được kiểm (AC-7, story 028a). */
export const ROOT_PREFIXES = ["docs/", "apps/", "packages/", "e2e/", "scripts/", "config/", ".claude/", ".github/"];

const PLACEHOLDER = /[<>*{}…]|NNN|\.\.\.|\s/;

/** Bỏ các khối code rào (```), nơi cây thư mục / ví dụ lệnh không phải tham chiếu. */
export function stripFencedBlocks(markdown: string): string {
  return markdown.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "");
}

function normalize(raw: string): string | null {
  let target = raw.trim();
  if (target === "" || target.startsWith("#")) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) && !/^[A-Za-z]:\\/.test(target)) return null; // http:, mailto:...
  target = target.replace(/#.*$/, "").replace(/:\d+(-\d+)?$/, "");
  if (target === "" || PLACEHOLDER.test(target)) return null;
  return target;
}

export interface DocPathRef {
  /** Đường dẫn tương đối gốc repo cần tồn tại. */
  path: string;
  /** Chuỗi gốc trong tài liệu. */
  raw: string;
}

/**
 * Lấy mọi đường dẫn cần kiểm trong một file markdown nằm ở `filePath` (tương đối gốc repo):
 * `backtick` hoặc link markdown bắt đầu bằng tiền tố gốc repo, hoặc link markdown tương đối.
 * Bỏ qua placeholder, hậu tố `:<dòng>`, `#anchor`, URL.
 */
export function extractDocPaths(markdown: string, filePath: string): DocPathRef[] {
  const text = stripFencedBlocks(markdown);
  const out: DocPathRef[] = [];
  const startsAtRoot = (p: string) => ROOT_PREFIXES.some((prefix) => p.startsWith(prefix));

  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    const target = normalize(m[1]);
    if (target && startsAtRoot(target)) out.push({ path: target, raw: m[1] });
  }
  for (const m of text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) {
    const target = normalize(m[1]);
    if (!target) continue;
    const path = startsAtRoot(target) ? target : join(dirname(filePath), target).replaceAll("\\", "/");
    out.push({ path, raw: m[1] });
  }
  return out;
}

/** File git đang quản lý cùng mọi thư mục cha. Nhờ vậy file chỉ có trên máy (thư mục build, file bị bỏ qua) không được tính, như trên CI. */
export function withParentDirs(trackedFiles: readonly string[]): ReadonlySet<string> {
  const out = new Set<string>();
  for (const file of trackedFiles) {
    for (let path = file; path !== "." && !out.has(path); path = dirname(path)) out.add(path);
  }
  return out;
}
