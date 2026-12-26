import { MOVE_NAME_PATTERN } from "./move-package.ts";
import { shQuote } from "./sh-quote.ts";

/** Phần để rõ của gói chuyển máy (183, ADR-0076 mục 8): mã nguồn của release, theo danh sách cho phép. Thuần, không I/O. */

/** Đủ để máy mới `pnpm install`, `pnpm build` và chạy. Thêm thư mục gốc mà build cần thì thêm vào đây. */
export const PACK_SOURCE_ROOTS: readonly string[] = ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.base.json", "apps", "packages", "scripts", "config/claude-cli.example.json"];

/** Thiếu một file trong đây thì gói không khôi phục được: bản đang chạy không đủ mới hoặc bị hỏng. */
export const PACK_REQUIRED_FILES: readonly string[] = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  "scripts/service/setup-mac.sh",
  "scripts/service/launcher.mjs",
  "apps/app/src/main.ts",
  "apps/app/src/cli/service/restore-service.ts",
];

const EXCLUDED_NAMES = new Set(["node_modules", "dist", "logs", "coverage", "test-results", "playwright-report"]);
/** Tên có thể mang bí mật hoặc dữ liệu: `x.local.json`, log, DB, khoá. */
const EXCLUDED_FILE = /\.local(?:\.|$)|\.(?:log|key|pem|pfx|p12|db3?|sqlite3?)(?:$|[.-])/;

const segmentsOf = (relativePath: string): string[] => relativePath.toLowerCase().split(/[\\/]+/).filter((s) => s !== "");

/** true = file hoặc thư mục được vào phần để rõ. Hai lớp: thuộc danh sách cho phép, và không phải thứ có thể mang bí mật. Không phân biệt hoa thường. */
export function shouldPackSource(relativePath: string): boolean {
  const segments = segmentsOf(relativePath);
  if (segments.length === 0) return false;
  const allowed = PACK_SOURCE_ROOTS.some((root) => {
    const wanted = segmentsOf(root);
    // Thư mục cha của một mục được phép cũng phải đi qua được.
    return wanted.every((s, i) => segments[i] === undefined || segments[i] === s);
  });
  return allowed && !segments.some((s) => s.startsWith(".") || EXCLUDED_NAMES.has(s) || EXCLUDED_FILE.test(s));
}

/** Lệnh một dòng cho máy Mac mới: kiểm cả file trước khi giải nén, vì mã trong gói chạy trước khi có mật khẩu (ADR-0076 mục 9). */
export function moveCommand(packageName: string, sha256: string): string {
  if (!MOVE_NAME_PATTERN.test(packageName) || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error("tên gói hoặc sha256 sai dạng");
  const file = `${packageName}.tar.gz`;
  return `cd ~/Downloads && echo ${shQuote(`${sha256}  ${file}`)} | shasum -a 256 -c && tar -xzf ${file} -C ~ && sh ~/${packageName}/setup-mac.sh`;
}
