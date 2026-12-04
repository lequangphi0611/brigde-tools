import { formatServiceLine } from "./domain/format-service-line.ts";
import type { InstallRequest } from "./install-service.ts";
import type { ServiceResult } from "./service-result.ts";
import { TaskSchedulerError } from "./task-scheduler.port.ts";

export const OPERATE_COMMANDS = ["start", "stop", "restart", "status", "uninstall"] as const;
export type OperateCommand = (typeof OPERATE_COMMANDS)[number];

export const USAGE_LINES: readonly string[] = [
  "Cách dùng: service <lệnh>",
  "  install [--dir <thư mục>] [--port <số>] [--commit <hash>]   cài và chạy nền (chỉ từ thư mục nguồn, qua pnpm -s service)",
  "  start | stop | restart | status | uninstall",
];

export interface RunServiceDeps {
  readonly install: (request: InstallRequest) => Promise<ServiceResult>;
  readonly operate: Readonly<Record<OperateCommand, (installRoot: string) => Promise<ServiceResult>>>;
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
  const op = OPERATE_COMMANDS.find((c) => c === command);
  if (!op || rest.length > 0) return usage();
  return deps.operate[op](deps.installRoot);
}
