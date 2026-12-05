import path from "node:path";

export const DEFAULT_INSTALL_DIR = "C:\\tools\\bridge-tools";

export type InstallDirReason = "relative" | "unc" | "inside_source" | "contains_source";
export type InstallDirResult = { readonly ok: true; readonly dir: string } | { readonly ok: false; readonly reason: InstallDirReason };

/** Tuyệt đối theo nền tảng (win32 đòi ổ đĩa hoặc UNC). Chép logic nhỏ từ `data-dir.ts` để domain của CLI không import module infrastructure. */
function isAbsoluteFor(platform: string, p: string): boolean {
  if (platform === "win32") return path.win32.isAbsolute(p) && /^([A-Za-z]:|[\\/]{2})/.test(p);
  return path.posix.isAbsolute(p);
}

/** Ràng buộc thư mục cài (ADR-0026): tuyệt đối, không UNC (khoá/WAL không tin cậy trên ổ mạng), không lồng với thư mục nguồn. Thuần, không I/O. */
export function validateInstallDir(dir: string, sourceDir: string, platform: string): InstallDirResult {
  const p = platform === "win32" ? path.win32 : path.posix;
  if (platform === "win32" && /^[\\/]{2}/.test(dir)) return { ok: false, reason: "unc" };
  if (!isAbsoluteFor(platform, dir)) return { ok: false, reason: "relative" };
  const norm = (x: string) => {
    const n = p.resolve(x).replace(/[\\/]+$/, "");
    return platform === "win32" ? n.toLowerCase() : n;
  };
  const d = norm(dir);
  const s = norm(sourceDir);
  if (d === s || d.startsWith(s + p.sep)) return { ok: false, reason: "inside_source" };
  if (s.startsWith(d + p.sep)) return { ok: false, reason: "contains_source" };
  return { ok: true, dir: p.resolve(dir) };
}
