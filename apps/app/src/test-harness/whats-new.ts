import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Một file của thư mục đợt giả: tên file (không đường dẫn) và nội dung nguyên văn. */
export interface WhatsNewBatchFileSeed {
  readonly name: string;
  readonly content: string;
}

/** Mọi thư mục đợt giả đã dùng trong process: xoá một lần khi process thoát (một móc chung, không một móc mỗi lần lắp). */
const created = new Set<string>();
let exitHooked = false;
function track(dir: string): void {
  created.add(dir);
  if (exitHooked) return;
  exitHooked = true;
  process.once("exit", () => {
    for (const d of created) rmSync(d, { recursive: true, force: true });
  });
}

/**
 * Thư mục đợt giả của nhánh fake (125, D-8): riêng mỗi lần lắp ráp, dưới thư mục tạm của hệ điều hành, khác `WHATS_NEW_BATCH_DIR`
 * (app fake không bao giờ đọc đợt thật của repo). Mặc định **vắng** (= không có đợt nào, như bộ đọc 122 coi thư mục vắng); chỉ tạo
 * khi harness nạp file, để các test chỉ `buildDeps("fake")` không để lại thư mục rỗng. Nguồn đợt fake là chính `readWhatsNewBatchDir`
 * trỏ vào `dir`.
 */
export class FakeWhatsNewBatchDir {
  readonly dir: string;

  constructor(base: string = tmpdir()) {
    this.dir = path.join(base, `bridge-tools-whats-new-${randomUUID()}`);
  }

  /** Thay toàn bộ thư mục bằng `files` (đã kiểm tên ở route harness). */
  replace(files: readonly WhatsNewBatchFileSeed[]): void {
    this.clear();
    mkdirSync(this.dir, { recursive: true });
    track(this.dir);
    for (const f of files) writeFileSync(path.join(this.dir, f.name), f.content, "utf8");
  }

  /** Về vắng (không có đợt nào). */
  clear(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }
}
