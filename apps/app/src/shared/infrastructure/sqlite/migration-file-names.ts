import { StorageError } from "./storage-error.ts";

/** Thuần (không I/O, không node:*): phân tích tên file migration. Tách khỏi `migrations.ts` để domain/CLI dùng không kéo `node:fs`. */

const FILE_PATTERN = /^(\d{4})-([a-z0-9-]+)\.sql$/;

/** Thuần: từ danh sách tên file trong thư mục migrations → danh sách (số, tên file) đã sắp. Ném `invalid_migrations`. */
export function parseMigrationFileNames(fileNames: readonly string[]): Array<{ number: number; fileName: string }> {
  const parsed: Array<{ number: number; fileName: string }> = [];
  for (const fileName of fileNames) {
    if (!fileName.toLowerCase().endsWith(".sql")) continue;
    const match = FILE_PATTERN.exec(fileName);
    if (!match) {
      throw new StorageError("invalid_migrations", `Tên file migration sai mẫu: ${fileName}`);
    }
    parsed.push({ number: Number(match[1]), fileName });
  }
  parsed.sort((a, b) => a.number - b.number);
  assertContiguous(parsed.map((p) => p.number));
  return parsed;
}

export function assertContiguous(numbers: readonly number[]): void {
  numbers.forEach((n, i) => {
    if (n === numbers[i - 1]) {
      throw new StorageError("invalid_migrations", `Hai migration cùng số ${n}`);
    }
    if (n !== i + 1) {
      throw new StorageError("invalid_migrations", `Chuỗi migration không liên tục: thiếu số ${i + 1}`);
    }
  });
}
