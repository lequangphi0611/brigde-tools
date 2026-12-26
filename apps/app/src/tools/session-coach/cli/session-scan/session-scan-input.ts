export const MAX_SOURCES = 5;
export const DEFAULT_DAYS = 30;
export const DEFAULT_MAX_MINUTES = 15;

export const USAGE = `Cách dùng:
  pnpm -s session-scan --check-path --path <thư mục> [--path <thư mục> …]
  pnpm -s session-scan --path <thư mục> [--path <thư mục> …] [--days <1-3650>] [--max-minutes <1-120>]

  Chỉ đọc transcript Claude Code trên chính máy này. Không lưu gì, không ghi file, không gọi AI, không cần app đang chạy.
  Màn hình chỉ in mã, số đếm, thời gian, ngày và phiên bản Claude Code; không in đường dẫn, tên dự án, lệnh hay prompt.
  --path <thư mục>  thư mục "projects" của Claude Code, tối đa ${MAX_SOURCES}, đọc theo thứ tự gõ:
                      WSL (gõ trên Windows)  "//wsl.localhost/<distro>/home/<tên>/.claude/projects"
                      Windows                "C:/Users/<tên>/.claude/projects"
                      Mac                    "/Users/<tên>/.claude/projects"
  --check-path      chỉ thử mở thư mục, xong trong vài giây; nên chạy trước
  --days <n>        chỉ tính n ngày gần đây (mặc định ${DEFAULT_DAYS})
  --max-minutes <n> trần thời gian cả lệnh (mặc định ${DEFAULT_MAX_MINUTES})
`;

export type SessionScanArgs =
  | { readonly kind: "help" }
  | { readonly kind: "usage" }
  | { readonly kind: "run"; readonly checkOnly: boolean; readonly paths: readonly string[]; readonly days: number; readonly maxMinutes: number };

function intIn(v: string, min: number, max: number): number | undefined {
  if (!/^\d{1,6}$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}

export function parseSessionScanArgv(argv: readonly string[]): SessionScanArgs {
  const args = argv.filter((a) => a !== "--");
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) return { kind: "help" };
  const paths: string[] = [];
  let checkOnly = false;
  let days: number | undefined;
  let maxMinutes: number | undefined;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === "--check-path") {
      if (checkOnly) return { kind: "usage" };
      checkOnly = true;
      continue;
    }
    const v = args[++i];
    if (v === undefined || v.startsWith("--")) return { kind: "usage" };
    if (flag === "--path") {
      if (paths.includes(v)) return { kind: "usage" };
      paths.push(v);
    } else if (flag === "--days" && days === undefined) {
      if ((days = intIn(v, 1, 3650)) === undefined) return { kind: "usage" };
    } else if (flag === "--max-minutes" && maxMinutes === undefined) {
      if ((maxMinutes = intIn(v, 1, 120)) === undefined) return { kind: "usage" };
    } else return { kind: "usage" };
  }
  if (paths.length === 0 || paths.length > MAX_SOURCES) return { kind: "usage" };
  return { kind: "run", checkOnly, paths, days: days ?? DEFAULT_DAYS, maxMinutes: maxMinutes ?? DEFAULT_MAX_MINUTES };
}
