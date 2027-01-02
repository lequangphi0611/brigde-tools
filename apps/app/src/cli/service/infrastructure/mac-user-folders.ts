import path from "node:path";
import type { InstallFiles } from "../install-files.port.ts";
import type { UserFolders } from "../user-folders.port.ts";

/** Downloads và Desktop của macOS (182): tên thư mục trên đĩa luôn là tiếng Anh, Finder chỉ dịch lúc hiển thị. Không có thư mục → null. */
export class MacUserFolders implements UserFolders {
  constructor(
    private readonly homedir: string,
    private readonly files: Pick<InstallFiles, "exists">,
  ) {}

  async downloads(): Promise<string | null> {
    return this.existing("Downloads");
  }

  async desktop(): Promise<string | null> {
    return this.existing("Desktop");
  }

  private existing(name: string): string | null {
    const dir = path.posix.join(this.homedir, name);
    return this.files.exists(dir) ? dir : null;
  }
}
