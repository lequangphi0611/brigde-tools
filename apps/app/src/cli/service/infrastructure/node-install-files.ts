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
  writeText(file: string, content: string, mode?: number): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (mode === undefined) {
      fs.writeFileSync(file, content, "utf8");
      return;
    }
    // Mở (cắt rỗng), đặt quyền bằng fchmod (không chịu umask, áp cả file đã có), rồi mới ghi nội dung.
    const fd = fs.openSync(file, "w", mode);
    try {
      fs.fchmodSync(fd, mode);
      fs.writeFileSync(fd, content, "utf8");
    } finally {
      fs.closeSync(fd);
    }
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
