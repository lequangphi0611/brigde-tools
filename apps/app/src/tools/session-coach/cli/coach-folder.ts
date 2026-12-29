import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const OUTPUT_DIR = ".session-coach";

/**
 * Thư mục `.session-coach` trong thư mục người dùng: ngoài repo, ngoài thư mục dữ liệu của app (nơi được sao lưu và chuyển máy). **Chỗ duy nhất của
 * tool được ghi đĩa** (luật L20); mỗi lệnh chỉ ghi, đọc, xoá được file đúng khuôn tên của nó. Lỗi ném ra ngoài; người gọi chỉ in mã, vì thông điệp có
 * đường dẫn.
 */
export class CoachFolder {
  private readonly dir: string;
  private readonly own: RegExp;

  constructor(home: string, own: RegExp) {
    this.dir = path.join(home, OUTPUT_DIR);
    this.own = own;
  }

  private at(name: string): string {
    if (!this.own.test(name)) throw new Error("tên file lạ");
    return path.join(this.dir, name);
  }

  /** Ghi đè file cũ cùng tên. */
  async write(name: string, content: string): Promise<void> {
    const file = this.at(name);
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await this.assertRealDirectory();
    // Ghi ra file tạm rồi đổi tên: đứt giữa chừng thì file cũ còn nguyên, và tên có sẵn là liên kết thì đích của nó không bị ghi.
    const draft = `${file}.tmp`;
    await rm(draft, { force: true });
    await writeFile(draft, content, { flag: "wx", mode: 0o600 });
    for (let tries = 0; ; tries++) {
      try {
        return await rename(draft, file);
      } catch (e) {
        // Trên Windows, phần mềm diệt virus hay giữ file vừa ghi một thoáng.
        if (tries < 5 && /^(?:EPERM|EACCES|EBUSY)$/.test((e as NodeJS.ErrnoException).code ?? "")) {
          await new Promise((done) => setTimeout(done, 100));
          continue;
        }
        await rm(draft, { force: true });
        throw e;
      }
    }
  }

  /** `null` khi chưa có. */
  async read(name: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.at(name));
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return null;
      throw e;
    }
  }

  async names(): Promise<readonly string[]> {
    try {
      await this.assertRealDirectory();
      return (await readdir(this.dir)).filter((n) => this.own.test(n)).sort();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
  }

  /** Xoá file đúng khuôn, trừ file `keeps` giữ lại; trả số file. Không có gì thì 0. */
  async clear(keeps: (name: string) => boolean = () => false): Promise<number> {
    const gone = (await this.names()).filter((n) => !keeps(n));
    for (const n of gone) await rm(path.join(this.dir, n), { force: true });
    // File tạm của lần ghi bị ngắt giữa chừng.
    for (const n of await readdir(this.dir).catch(() => [])) if (n.endsWith(".tmp") && this.own.test(n.slice(0, -4))) await rm(path.join(this.dir, n), { force: true });
    // Còn file khác thì để nguyên thư mục.
    await rmdir(this.dir).catch(() => {});
    return gone.length;
  }

  private async assertRealDirectory(): Promise<void> {
    if (!(await lstat(this.dir)).isDirectory()) throw new Error("không phải thư mục");
  }
}
