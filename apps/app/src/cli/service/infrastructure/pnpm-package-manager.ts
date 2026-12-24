import fs from "node:fs";
import path from "node:path";
import { pnpmCommand } from "../domain/pnpm-command.ts";
import type { PackageEnv, PackageManager, PackageResult } from "../package-manager.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

export interface PnpmPackageManagerOptions {
  readonly nodePath: string;
  /**
   * `npm_execpath` (pnpm.cjs/.js chạy bằng node, `pnpm.exe` chạy thẳng); Node ≥ 20 trên Windows không spawn được `pnpm.cmd` khi không shell.
   * Rỗng/không hợp lệ (chạy từ `bridge-tools.cmd` hoặc lối tắt, không qua pnpm) → `cmd.exe /d /s /c pnpm <đối số cố định>` (020b, ADR-0027); macOS: `/usr/bin/env pnpm <đối số>` (182).
   */
  readonly pnpmPath: string;
  /** Đường dẫn tuyệt đối tới cmd.exe (xem `resolveCmdPath`); mặc định `cmd.exe` theo PATH. */
  readonly cmdPath?: string;
  /** (179) `process.platform`: macOS nhận thêm pnpm standalone không đuôi và không có `cmd.exe`. Mặc định Windows. */
  readonly platform?: string;
  readonly run?: RunProcess;
  /** Ghi nối vào file log; mặc định `fs.appendFileSync` (tạo thư mục cha). Lỗi ghi log bị nuốt. */
  readonly appendLog?: (file: string, text: string) => void;
  readonly timeoutMs?: number;
}

/** `%ComSpec%` nếu là đường dẫn Windows tuyệt đối, ngược lại `<SystemRoot>\System32\cmd.exe` (không dựa vào PATH của phiên). */
export function resolveCmdPath(env: Readonly<Record<string, string | undefined>>): string {
  const comSpec = env["ComSpec"] ?? env["COMSPEC"];
  if (comSpec && /^[A-Za-z]:[\\/]/.test(comSpec)) return comSpec;
  const root = env["SystemRoot"] ?? env["SYSTEMROOT"];
  return path.win32.join(root && /^[A-Za-z]:[\\/]/.test(root) ? root : "C:\\Windows", "System32", "cmd.exe");
}

/** pnpm trong một thư mục: `node <npm_execpath>` (.js/.cjs/.mjs), `<npm_execpath>` (.exe) hoặc `cmd /c pnpm` (không có npm_execpath hợp lệ), `install --frozen-lockfile` / `build`. Không ném. */
export class PnpmPackageManager implements PackageManager {
  private readonly run: RunProcess;
  constructor(private readonly options: PnpmPackageManagerOptions) {
    this.run = options.run ?? runProcess;
  }

  install(dir: string, logFile: string, env?: PackageEnv): Promise<PackageResult> {
    return this.exec(dir, logFile, ["install", "--frozen-lockfile"], env);
  }

  build(dir: string, logFile: string, env?: PackageEnv): Promise<PackageResult> {
    return this.exec(dir, logFile, ["build"], env);
  }

  private command(args: readonly string[]): [executable: string, args: readonly string[]] {
    const { pnpmPath, platform, nodePath, cmdPath } = this.options;
    const command = pnpmCommand(pnpmPath, platform);
    if (command) return command.viaNode ? [nodePath, [pnpmPath, ...args]] : [pnpmPath, args];
    if (platform === "darwin") return ["/usr/bin/env", ["pnpm", ...args]];
    // Đối số là hằng của code (không có dữ liệu người dùng) nên đi qua cmd.exe an toàn; pnpm tìm trong PATH của phiên (corepack theo packageManager của zip).
    return [cmdPath ?? "cmd.exe", ["/d", "/s", "/c", `pnpm ${args.join(" ")}`]];
  }

  private async exec(dir: string, logFile: string, args: readonly string[], env?: PackageEnv): Promise<PackageResult> {
    const [exe, exeArgs] = this.command(args);
    const outcome = await this.run(exe, exeArgs, { cwd: dir, timeoutMs: this.options.timeoutMs ?? 15 * 60_000, ...(env ? { env } : {}) });
    const append = this.options.appendLog ?? appendFile;
    try {
      append(logFile, `$ pnpm ${args.join(" ")} (cwd=${dir})\n${outcome.stdout}${outcome.stderr}[exit=${outcome.code ?? outcome.failure ?? "none"}]\n`);
    } catch {
      // không ghi được log không làm hỏng việc cài
    }
    return outcome.code === 0 ? { ok: true } : { ok: false, exitCode: outcome.code };
  }
}

function appendFile(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, text, "utf8");
}
