import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { backupFolderSize } from "./backup-folder-size.ts";

let dir: string;
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "backup-size-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("228: đếm mọi file trong thư mục sao lưu, không đếm thư mục con; chưa có thư mục thì 0; không phải thư mục thì null", () => {
  expect(backupFolderSize(dir)).toEqual({ files: 0, bytes: 0 });
  mkdirSync(path.join(dir, "backups", "con"), { recursive: true });
  writeFileSync(path.join(dir, "backups", "auto-20261201-000000.db"), "x".repeat(100));
  writeFileSync(path.join(dir, "backups", "app-20261201.db"), "x".repeat(50));
  writeFileSync(path.join(dir, "backups", "con", "khac.db"), "x".repeat(7));
  expect(backupFolderSize(dir)).toEqual({ files: 2, bytes: 150 });
  const file = path.join(dir, "khong-phai-thu-muc");
  mkdirSync(file);
  writeFileSync(path.join(file, "backups"), "");
  expect(backupFolderSize(file)).toBeNull();
});
