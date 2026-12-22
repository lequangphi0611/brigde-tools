import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { z } from "zod";
import type { WhatsNewCatalog } from "../contexts/whats-new/application/whats-new-catalog.ts";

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

/** Tên file của thư mục đợt giả: không `/`, `\\`, `..`, không bắt đầu bằng dấu chấm, ≤ 80 ký tự. */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const MAX_FILES = 20;
const MAX_CONTENT_BYTES = 64 * 1024;

const fileSchema = z
  .object({
    name: z.string().regex(FILE_NAME).refine((n) => !n.includes("..")),
    content: z.string().refine((c) => Buffer.byteLength(c, "utf8") <= MAX_CONTENT_BYTES),
  })
  .strict();
/** Tên trùng (không phân biệt hoa thường, như đĩa Windows) → sai: "thay toàn bộ thư mục bằng các file này" phải tất định. */
const seedSchema = z
  .object({ files: z.array(fileSchema).max(MAX_FILES) })
  .strict()
  .refine((b) => new Set(b.files.map((f) => f.name.toLowerCase())).size === b.files.length);

export interface WhatsNewHarness {
  readonly routes: Hono;
  reset(): void;
}

/**
 * Harness Có gì mới (125, D-8). Chỉ lắp ở nhánh fake. Không phát tín hiệu đẩy, không có route đọc dấu đã xem.
 * - `POST /__test__/whats-new/batches { files: [{ name, content }] }` (0–20 file; `name` khớp `FILE_NAME`; `content` ≤ 64 KiB, có thể
 *   là JSON hỏng): **thay** toàn bộ thư mục đợt giả rồi gọi lại đúng `WhatsNewCatalog.load()` như lúc khởi động; trả
 *   `{ ok: true, published, skipped, invalid: [<tên file lỗi>] }` (theo thứ tự tên file). Sai → `400 { error: "invalid_body" }`, thư
 *   mục giữ nguyên.
 * `/reset`: thư mục về vắng + `load()` (0 đợt); bảng `whats_new_seen` do `clearAllTables` xoá.
 */
export function whatsNewHarness(deps: { batchDir: FakeWhatsNewBatchDir; catalog: Pick<WhatsNewCatalog, "load"> }): WhatsNewHarness {
  const routes = new Hono();
  routes.post("/batches", async (c) => {
    const body = seedSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    deps.batchDir.replace(body.data.files);
    const report = deps.catalog.load();
    return c.json({ ok: true, published: report.published, skipped: report.skipped, invalid: report.invalid.map((f) => f.file) });
  });
  return {
    routes,
    reset: () => {
      deps.batchDir.clear();
      deps.catalog.load();
    },
  };
}
