import { formatDeployLine } from "./domain/format-deploy-line.ts";
import { formatServiceLine } from "./domain/format-service-line.ts";
import type { DeployRequest } from "./deploy-service.ts";
import type { InstallRequest } from "./install-service.ts";
import type { RollbackRequest } from "./rollback-service.ts";
import type { ServiceResult } from "./service-result.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

export const OPERATE_COMMANDS = ["start", "stop", "restart", "status", "uninstall"] as const;
export type OperateCommand = (typeof OPERATE_COMMANDS)[number];

export const USAGE_LINES: readonly string[] = [
  "Cách dùng: service <lệnh>",
  "  install [--dir <thư mục>] [--port <số>] [--commit <hash>]   cài và chạy nền (chỉ từ thư mục nguồn, qua pnpm -s service)",
  "  start | stop | restart | status | uninstall",
  "  deploy [<đường dẫn zip>] [--yes]   cài bản mới từ zip (mặc định: zip brigde-tools*.zip mới nhất trong Downloads)",
  "  rollback [--yes]                   về bản trước một bước",
  "  pack                               đóng gói app và dữ liệu để chuyển sang máy khác (Windows, từ bridge-tools.cmd); app trên máy này dừng hẳn",
  "  restore                            khôi phục từ gói chuyển máy (macOS; do setup-mac.sh trong gói gọi)",
  "  user list                          liệt kê tài khoản (khôi phục mật khẩu, 060)",
  "  user reset-password <username> [--yes]   đặt lại mật khẩu: in mật khẩu tạm một lần, buộc đổi ở lần đăng nhập kế tiếp",
];

export interface RunServiceDeps {
  readonly install: (request: InstallRequest) => Promise<ServiceResult>;
  readonly operate: Readonly<Record<OperateCommand, (installRoot: string) => Promise<ServiceResult>>>;
  /** `deploy`: tự in từng dòng khi chạy (không gom cuối), trả mã thoát. */
  readonly deploy: (request: DeployRequest) => Promise<0 | 1 | 2>;
  /** `rollback`: như `deploy`. */
  readonly rollback: (request: RollbackRequest) => Promise<0 | 1 | 2>;
  /** `restore` (180): như `deploy`; không nhận đối số. Không cài đặt = sai cú pháp. */
  readonly restore?: () => Promise<0 | 1 | 2>;
  /** `pack` (183): như `deploy`; không nhận đối số, chỉ chạy từ thư mục cài. Không cài đặt = sai cú pháp. */
  readonly pack?: () => Promise<0 | 1 | 2>;
  /** `user …` (060): nhận phần sau `user`; tự in từng dòng (kể cả `[user] FAIL usage`), trả mã thoát. Nạp động ở `main.ts`. */
  readonly user: (args: readonly string[]) => Promise<ServiceResult>;
  /** Thư mục cài dùng cho start/stop/restart/status/uninstall. */
  readonly installRoot: string;
  /** true khi chạy từ `<installRoot>\bridge-tools.cmd` (có `BRIDGE_TOOLS_ROOT`): lệnh `install` bị từ chối. */
  readonly fromInstallDir: boolean;
}

const usage = (): ServiceResult => ({ lines: [...USAGE_LINES, formatServiceLine("FAIL", "usage")], exitCode: 2 });

/** Phân tích cờ của `install`; `null` = sai cú pháp (cờ lạ, thiếu giá trị, lặp cờ, tham số thừa). */
function parseInstallFlags(args: readonly string[]): InstallRequest | null {
  const seen = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name !== "--dir" && name !== "--port" && name !== "--commit") return null;
    if (seen.has(name)) return null;
    let value: string | undefined;
    if (eq !== -1) value = arg.slice(eq + 1);
    else {
      value = args[++i];
    }
    if (value === undefined || value === "") return null;
    seen.set(name, value);
  }
  const port = seen.get("--port");
  return {
    ...(seen.has("--dir") ? { dir: seen.get("--dir")! } : {}),
    ...(port !== undefined ? { port: /^\d+$/.test(port) ? Number(port) : NaN } : {}),
    ...(seen.has("--commit") ? { commit: seen.get("--commit")! } : {}),
  };
}

/** Phân tích `deploy`: tối đa một đường dẫn (không bắt đầu bằng `--`), `--yes` tối đa một lần, vị trí bất kỳ; `null` = sai cú pháp. */
function parseDeployFlags(args: readonly string[]): DeployRequest | null {
  let zip: string | undefined;
  let yes = false;
  for (const arg of args) {
    if (arg === "--yes") {
      if (yes) return null;
      yes = true;
    } else if (arg.startsWith("--") || arg === "" || zip !== undefined) return null;
    else zip = arg;
  }
  return { yes, ...(zip !== undefined ? { zip } : {}) };
}

/** Phân tích `rollback`: chỉ `--yes` (một lần). */
function parseRollbackFlags(args: readonly string[]): RollbackRequest | null {
  if (args.length === 0) return { yes: false };
  return args.length === 1 && args[0] === "--yes" ? { yes: true } : null;
}

/** Điều phối `service <lệnh> [cờ]` (AC-20). Thuần theo `deps`: không đọc process, test bằng stub. Lỗi không lường trước thành một dòng FAIL (exit 1), không lộ stack. */
export async function runService(argv: readonly string[], deps: RunServiceDeps): Promise<ServiceResult> {
  try {
    return await dispatch(argv, deps);
  } catch (e) {
    const detail = e instanceof TaskSchedulerError ? ["task_scheduler", `code=${e.code}`] : ["unexpected"];
    return { lines: [formatServiceLine("FAIL", argv[0] ?? "service", ...detail)], exitCode: 1 };
  }
}

async function dispatch(argv: readonly string[], deps: RunServiceDeps): Promise<ServiceResult> {
  const [command, ...rest] = argv;
  if (command === "install") {
    if (deps.fromInstallDir) return { lines: [formatServiceLine("FAIL", "install", "run_from_source")], exitCode: 2 };
    const request = parseInstallFlags(rest);
    return request ? deps.install(request) : usage();
  }
  if (command === "deploy") {
    const request = parseDeployFlags(rest);
    return request ? { lines: [], exitCode: await deps.deploy(request) } : usage();
  }
  if (command === "rollback") {
    const request = parseRollbackFlags(rest);
    return request ? { lines: [], exitCode: await deps.rollback(request) } : usage();
  }
  if (command === "restore" && rest.length === 0 && deps.restore) return { lines: [], exitCode: await deps.restore() };
  if (command === "pack" && rest.length === 0 && deps.pack) {
    // Mã ghi gói phải là mã nằm trong gói: phía đọc chỉ nhận đúng phiên bản định dạng của nó.
    if (!deps.fromInstallDir) return { lines: [formatDeployLine("pack", "FAIL", "run_from_install")], exitCode: 2 };
    return { lines: [], exitCode: await deps.pack() };
  }
  if (command === "user") return deps.user(rest);
  const op = OPERATE_COMMANDS.find((c) => c === command);
  if (!op || rest.length > 0) return usage();
  return deps.operate[op](deps.installRoot);
}
