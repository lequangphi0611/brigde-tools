#!/usr/bin/env node
/**
 * Migration đã merge thì không sửa, xoá hay đổi tên (ADR-0008). Chạy trong `pnpm verify` và CI.
 * Mốc so: `MIGRATION_BASE` (CI đặt `HEAD^1`), không có thì điểm tách khỏi origin/main. So với cây làm việc, kể cả chưa commit.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = "apps/app/src/shared/infrastructure/sqlite/migrations";
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Các dòng `M|D|T <file>` của migration đã có ở `base` mà nay khác. */
export function changedMergedMigrations(cwd, base) {
  // --no-renames: đổi tên hiện thành xoá file cũ, không lọt.
  const out = git(cwd, "diff", "--no-renames", "--name-status", "--diff-filter=MDT", base, "--", DIR);
  return out === "" ? [] : out.split("\n");
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  let base = process.env.MIGRATION_BASE;
  try {
    base ||= git(root, "merge-base", "origin/main", "HEAD");
  } catch {
    console.log("[migrations] SKIP không có origin/main để so (CI vẫn kiểm)");
    process.exit(0);
  }
  const changed = changedMergedMigrations(root, base);
  if (changed.length > 0) {
    console.error("[migrations] FAIL migration đã merge bị đổi (ADR-0008), hãy thêm file mới:");
    for (const line of changed) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log("[migrations] OK");
}
