/** Tính trên chữ của đường dẫn, không chạm hệ file. Đoạn đầu của đường dẫn Windows là `c:`. */

/** Git Bash trên Windows viết `C:\x` là `/c/x`. */
export const splitPath = (p: string): readonly string[] =>
  p
    // Mac ghi chữ có dấu ở dạng tách rời; cùng một thư mục phải ra cùng một chuỗi.
    .normalize("NFC")
    .replaceAll("\\", "/")
    .replace(/^\/([A-Za-z])(?=\/|$)/, "$1:")
    .replace(/^[A-Za-z]:/, (d) => d.toLowerCase())
    .split("/")
    .filter((x) => x !== "" && x !== ".");

/** Thư mục sau `cd`; không đoán được (nháy, biến, `~`, `-`) thì `null`. */
export function resolved(cwd: string | null, target: string | null): string | null {
  if (target === null) return cwd === null ? null : splitPath(cwd).join("/");
  if (/^[~$%-]/.test(target)) return null;
  const absolute = /^(?:[\\/]|[A-Za-z]:)/.test(target);
  if (!absolute && cwd === null) return null;
  const out: string[] = [];
  for (const x of absolute ? splitPath(target) : [...splitPath(cwd as string), ...splitPath(target)]) {
    if (x === "..") out.pop();
    else out.push(x);
  }
  return out.join("/");
}
