import fs from "node:fs";
import path from "node:path";

/** Số file và tổng cỡ (byte) của `<dataDir>/backups` (228): bản định kỳ lẫn bản lúc deploy. Chưa có thư mục → 0 file; không đọc được → `null`. */
export function backupFolderSize(dataDir: string): { readonly files: number; readonly bytes: number } | null {
  const folder = path.join(dataDir, "backups");
  try {
    let files = 0;
    let bytes = 0;
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      // File có thể vừa bị dọn giữa hai lần đọc.
      const size = fs.statSync(path.join(folder, entry.name), { throwIfNoEntry: false })?.size;
      if (size === undefined) continue;
      files++;
      bytes += size;
    }
    return { files, bytes };
  } catch (e) {
    return (e as { code?: string }).code === "ENOENT" ? { files: 0, bytes: 0 } : null;
  }
}
