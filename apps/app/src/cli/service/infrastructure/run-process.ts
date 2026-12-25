import { spawn } from "node:child_process";

export interface ProcessOutcome {
  /** `null` khi không spawn được hoặc bị kill do quá hạn. */
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly failure?: "not_found" | "spawn_failed" | "timeout";
}

export type RunProcess = (executable: string, args: readonly string[], options?: { readonly cwd?: string; readonly timeoutMs?: number; readonly env?: Readonly<Record<string, string | undefined>> }) => Promise<ProcessOutcome>;

/** Chạy một process không shell, gom stdout/stderr. Không bao giờ reject. */
export const runProcess: RunProcess = (executable, args, options = {}) =>
  new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    const settle = (outcome: ProcessOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(executable, [...args], { shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], ...(options.cwd ? { cwd: options.cwd } : {}), ...(options.env ? { env: options.env } : {}) });
    } catch {
      resolve({ code: null, stdout, stderr, failure: "spawn_failed" });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
      settle({ code: null, stdout, stderr, failure: "timeout" });
    }, options.timeoutMs ?? 60_000);
    child.stdout?.setEncoding("utf8").on("data", (c: string) => (stdout += c));
    child.stderr?.setEncoding("utf8").on("data", (c: string) => (stderr += c));
    child.on("error", (e: NodeJS.ErrnoException) => settle({ code: null, stdout, stderr, failure: e.code === "ENOENT" ? "not_found" : "spawn_failed" }));
    child.on("close", (code) => settle(timedOut ? { code: null, stdout, stderr, failure: "timeout" } : { code, stdout, stderr }));
  });
