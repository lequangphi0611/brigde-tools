import { lstat, mkdir, readdir, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const OUTPUT_DIR = ".session-coach";
/** File mẫu của bản đầu không có giờ chạy; vẫn nhận để xoá được. */
const OWN_FILE = /^(?:samples-(?:windows|wsl|mac|linux)-[0-9a-f]{6}(?:-\d{8}T\d{6})?\.md|signals-(?:windows|wsl|mac|linux)-[0-9a-f]{6}\.json)$/;

/** Nơi lệnh ghi file cho người chạy (201 AC-10, AC-11). Lỗi ném ra ngoài; người gọi chỉ in mã, vì thông điệp có đường dẫn. */
export interface ScanOutput {
  /** Ghi đè file cũ cùng tên. */
  write(name: string, content: string): Promise<void>;
  /** Xoá mọi file do lệnh này ghi, trả số file. Không có gì thì trả 0. */
  clear(): Promise<number>;
}

/**
 * Thư mục `.session-coach` trong thư mục người dùng: ngoài repo, ngoài thư mục dữ liệu của app (nơi được sao lưu và chuyển máy).
 * **Chỗ duy nhất của tool được ghi đĩa** (luật L20).
 */
export class HomeScanOutput implements ScanOutput {
  private readonly dir: string;

  constructor(home: string) {
    this.dir = path.join(home, OUTPUT_DIR);
  }

  async write(name: string, content: string): Promise<void> {
    if (!OWN_FILE.test(name)) throw new Error("tên file lạ");
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await this.assertRealDirectory();
    const file = path.join(this.dir, name);
    // Gỡ trước rồi tạo mới: tên có sẵn là liên kết thì không ghi vào đích của nó.
    await rm(file, { force: true });
    await writeFile(file, content, { flag: "wx", mode: 0o600 });
  }

  async clear(): Promise<number> {
    try {
      await this.assertRealDirectory();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return 0;
      throw e;
    }
    const own = (await readdir(this.dir)).filter((n) => OWN_FILE.test(n));
    for (const n of own) await rm(path.join(this.dir, n), { force: true });
    // Còn file của người khác thì để nguyên thư mục.
    await rmdir(this.dir).catch(() => {});
    return own.length;
  }

  private async assertRealDirectory(): Promise<void> {
    if (!(await lstat(this.dir)).isDirectory()) throw new Error("không phải thư mục");
  }
}
