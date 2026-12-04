import fs from "node:fs";
import path from "node:path";
import type { CopyFilter, FileStat, InstallFiles } from "../install-files.port.ts";

/** File hệ thống thật cho lệnh cài. `readText` ném lỗi có `code` (ENOENT) như `fs`. */
export class NodeInstallFiles implements InstallFiles {
  ensureDir(dir: string): void {
    fs.mkdirSync(dir, { recursive: true });
  }
  copyTree(from: string, to: string, filter: CopyFilter): void {
    fs.cpSync(from, to, {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(from, src);
        return rel === "" || filter(rel);
      },
    });
  }
  writeText(file: string, content: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, "utf8");
  }
  readText(file: string): string {
    return fs.readFileSync(file, "utf8");
  }
  readTextOrNull(file: string): string | null {
    try {
      return fs.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  }
  exists(p: string): boolean {
    return fs.existsSync(p);
  }
  listDir(dir: string): readonly string[] {
    try {
      return fs.readdirSync(dir);
    } catch {
      return [];
    }
  }
  removeTree(dir: string): void {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  stat(p: string): FileStat | null {
    try {
      const s = fs.statSync(p);
      return { mtimeMs: s.mtimeMs, size: s.size, isFile: s.isFile() };
    } catch {
      return null;
    }
  }
  copyFile(from: string, to: string): void {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  removeFile(file: string): void {
    fs.rmSync(file, { force: true });
  }
}
