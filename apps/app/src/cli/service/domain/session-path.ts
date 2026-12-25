import path from "node:path";

const TEMP_ROOTS = ["/tmp", "/private/tmp", "/var/folders", "/private/var/folders"];

const under = (dir: string, root: string): boolean => dir === root || dir.startsWith(`${root}/`);

/**
 * Các thư mục của PATH phiên cài còn dùng được cho app nền macOS (179, AC-3): tuyệt đối, không chứa `node_modules`
 * (pnpm tự chèn), không nằm trong mã nguồn, không phải thư mục tạm chỉ sống theo cửa sổ Terminal.
 */
export function durablePathDirs(dirs: readonly string[], sourceDir: string): string[] {
  const source = path.posix.resolve(sourceDir).toLowerCase();
  const seen = new Set<string>();
  for (const raw of dirs) {
    if (!path.posix.isAbsolute(raw)) continue;
    const dir = path.posix.resolve(raw);
    const segments = dir.split("/");
    if (segments.includes("node_modules") || segments.includes("fnm_multishells")) continue;
    if (under(dir.toLowerCase(), source) || TEMP_ROOTS.some((root) => under(dir, root))) continue;
    seen.add(dir);
  }
  return [...seen];
}
