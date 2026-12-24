import fs from "node:fs";
import type { AppProcesses } from "../app-processes.port.ts";
import { TaskSchedulerError } from "../task-scheduler.port.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

export interface PosixAppProcessesOptions {
  /** Mặc định `/usr/bin/env`. */
  readonly envExecutable?: string;
  /** Mặc định `/bin/ps`. */
  readonly psExecutable?: string;
  /** Locale cho `ps`: locale C làm hỏng chữ Việt trong dòng lệnh. macOS luôn có `en_US.UTF-8`. */
  readonly locale?: string;
  readonly timeoutMs?: number;
  readonly run?: RunProcess;
  readonly realpath?: (p: string) => string;
  readonly kill?: (pid: number, signal: NodeJS.Signals) => void;
}

interface ProcessRow {
  readonly pid: number;
  readonly ppid: number;
  readonly command: string;
}

/** Process node của app trên macOS (179, ADR-0075): đọc bảng process bằng `ps`, dừng cây con bằng SIGKILL từ gốc xuống. */
export class PosixAppProcesses implements AppProcesses {
  constructor(private readonly options: PosixAppProcessesOptions = {}) {}

  async find(installRoot: string): Promise<readonly number[]> {
    const root = installRoot.replace(/\/+$/, "");
    const roots = [root];
    try {
      const real = (this.options.realpath ?? fs.realpathSync.native)(root).replace(/\/+$/, "");
      if (real !== root) roots.push(real);
    } catch {
      // thư mục không còn: chỉ dùng đường dẫn gốc
    }
    // Có `--import tsx` để không dừng nhầm trình soạn thảo đang mở đúng file main.ts.
    const starts = roots.map((r) => `--import tsx ${r}/releases/`);
    return (await this.table())
      .filter(({ command }) =>
        starts.some((start) => {
          const at = command.indexOf(start);
          return at !== -1 && command.includes("/apps/app/src/main.ts", at + start.length);
        }),
      )
      .map(({ pid }) => pid);
  }

  async killTree(pid: number): Promise<void> {
    const rows = await this.table();
    const tree = [pid];
    for (let i = 0; i < tree.length; i++) {
      for (const row of rows) if (row.ppid === tree[i] && !tree.includes(row.pid)) tree.push(row.pid);
    }
    const kill = this.options.kill ?? ((target, signal) => void process.kill(target, signal));
    let failure: string | null = null;
    for (const target of tree) {
      try {
        kill(target, "SIGKILL");
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        // Một process không dừng được thì vẫn dừng nốt phần còn lại của cây.
        if (code !== "ESRCH") failure ??= code ?? "unknown";
      }
    }
    if (failure !== null) throw new TaskSchedulerError(`kill_${failure}`);
  }

  private async table(): Promise<readonly ProcessRow[]> {
    const { run = runProcess, envExecutable = "/usr/bin/env", psExecutable = "/bin/ps", locale = "en_US.UTF-8", timeoutMs = 15_000 } = this.options;
    const outcome = await run(envExecutable, [`LC_ALL=${locale}`, psExecutable, "-axww", "-o", "pid=,ppid=,command="], { timeoutMs });
    if (outcome.code !== 0) throw new TaskSchedulerError(`process_find_${outcome.failure ?? outcome.code ?? "none"}`);
    return outcome.stdout.split("\n").flatMap((line) => {
      const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
      return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), command: m[3]! }] : [];
    });
  }
}
