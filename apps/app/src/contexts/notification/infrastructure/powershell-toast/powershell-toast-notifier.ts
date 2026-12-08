import { spawn } from "node:child_process";
import path from "node:path";
import { ToastFailure, type Notifier, type Toast } from "../../../../tools/translator/shared/ports/notifier.port.ts";
import { buildToastXml } from "./build-toast-xml.ts";
import { encodedToastScript } from "./toast-script.ts";

export interface PowerShellToastNotifierOptions {
  /** Mặc định `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` (thiếu `SystemRoot` → `powershell.exe`). */
  readonly executable?: string;
  /** Lệnh thêm đặt trước các đối số cố định (test: đường dẫn tới fake-powershell.mjs khi `executable` là node). */
  readonly prefixArgs?: readonly string[];
  readonly timeoutMs?: number;
  /** Tiêm `spawn` (test kiểm tuỳ chọn shell/windowsHide). */
  readonly spawnProcess?: typeof spawn;
}

export const LOCAL_URL_PREFIX = "http://localhost:";

/** `launch` chỉ được là `http://localhost:<port>/…` thật sự: không userinfo, không host khác (parse bằng URL, không so tiền tố). */
function isLocalLaunchUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" && u.hostname === "localhost" && u.username === "" && u.password === "" && u.port !== "";
  } catch {
    return false;
  }
}

export function defaultPowerShellPath(env: NodeJS.ProcessEnv = process.env): string {
  const root = env.SystemRoot;
  return root ? path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
}

/** Toast Windows qua PowerShell (ADR-0005, ADR-0016). Không shell; dữ liệu chỉ đi qua stdin; stderr không bao giờ đọc ra lỗi. */
export class PowerShellToastNotifier implements Notifier {
  private readonly executable: string;
  private readonly prefixArgs: readonly string[];
  private readonly timeoutMs: number;
  private readonly spawnProcess: typeof spawn;

  constructor(options: PowerShellToastNotifierOptions = {}) {
    this.executable = options.executable ?? defaultPowerShellPath();
    this.prefixArgs = options.prefixArgs ?? [];
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.spawnProcess = options.spawnProcess ?? spawn;
  }

  async notify(toast: Toast): Promise<void> {
    if (toast.title.trim() === "" || !isLocalLaunchUrl(toast.openUrl)) throw new ToastFailure("bad_toast");
    const stdin = `${Buffer.from(buildToastXml(toast), "utf8").toString("base64")}\n`;
    const args = [...this.prefixArgs, "-NoProfile", "-NonInteractive", "-EncodedCommand", encodedToastScript()];

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };
      const child = this.spawnProcess(this.executable, args, { shell: false, windowsHide: true, stdio: ["pipe", "ignore", "ignore"] });
      const timer = setTimeout(() => {
        child.kill();
        settle(() => reject(new ToastFailure("timeout")));
      }, this.timeoutMs);
      child.on("error", (e: NodeJS.ErrnoException) =>
        settle(() => reject(new ToastFailure(e.code === "ENOENT" ? "not_found" : "process_failed"))),
      );
      child.on("close", (code) =>
        settle(() => (code === 0 ? resolve() : reject(new ToastFailure("process_failed", code ?? undefined)))),
      );
      child.stdin.on("error", () => {
        // process thoát trước khi đọc hết stdin: kết quả do exit code quyết định
      });
      child.stdin.end(stdin);
    });
  }
}
