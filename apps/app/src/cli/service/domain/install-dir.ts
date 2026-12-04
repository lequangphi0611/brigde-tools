import path from "node:path";
import { isAbsoluteFor } from "../../../shared/infrastructure/data-dir.ts";

export const DEFAULT_INSTALL_DIR = "C:\\tools\\bridge-tools";

export type InstallDirReason = "relative" | "unc" | "inside_source" | "contains_source";
export type InstallDirResult = { readonly ok: true; readonly dir: string } | { readonly ok: false; readonly reason: InstallDirReason };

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
