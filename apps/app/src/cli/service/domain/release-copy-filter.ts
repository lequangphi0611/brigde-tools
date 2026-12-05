const EXCLUDED_DIRS = new Set(["node_modules", ".git", "test-results", "playwright-report", "logs"]);

/**
 * Bộ lọc chép thư mục nguồn vào release (AC-7): bỏ mọi `node_modules`, `.git`, `test-results`, `playwright-report`,
 * `logs`, `apps\app\web\dist` và `*.db`, `*.db-wal`, `*.db-shm`. Giữ `config\*.local.json`. `relativePath` phân tách bằng `\` hoặc `/`. true = chép.
 */
export function shouldCopyToRelease(relativePath: string): boolean {
  const segments = relativePath.split(/[\\/]+/).filter((s) => s !== "");
  if (segments.some((s) => EXCLUDED_DIRS.has(s))) return false;
  const last = segments[segments.length - 1] ?? "";
  if (/\.db(?:-wal|-shm)?$/.test(last)) return false;
  if (segments.length >= 4 && segments[0] === "apps" && segments[1] === "app" && segments[2] === "web" && segments[3] === "dist") return false;
  return true;
}
