import fs from "node:fs";
import type { AppProcesses } from "../app-processes.port.ts";
import { TaskSchedulerError } from "../task-scheduler.port.ts";
import { psQuote } from "../domain/task-definition.ts";
import type { PowerShell } from "./powershell.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

const ALREADY_GONE = 128; // taskkill: không tìm thấy process

/** Process node của app (ADR-0026 cách dừng iii): tìm bằng `Win32_Process`, dừng cây bằng `taskkill /PID /T /F` như `kill-process-tree.ts` của core-translate. */
export class WindowsAppProcesses implements AppProcesses {
  constructor(
    private readonly powershell: PowerShell,
    private readonly run: RunProcess = runProcess,
    private readonly realpath: (p: string) => string = (p) => fs.realpathSync(p),
  ) {}

  async find(installRoot: string): Promise<readonly number[]> {
    // Dòng lệnh có thể mang đường dẫn gốc (task/launcher) hoặc realpath (junction, symlink): khớp một trong hai, không phân biệt hoa/thường.
    const roots = [installRoot.replace(/[\\/]+$/, "")];
    try {
      const real = this.realpath(roots[0]!).replace(/[\\/]+$/, "");
      if (real.toLowerCase() !== roots[0]!.toLowerCase()) roots.push(real);
    } catch {
      // thư mục không còn: chỉ dùng đường dẫn gốc
    }
    const releases = roots.map((r) => psQuote(`${r}\\releases\\`)).join(",");
    const main = "\\apps\\app\\src\\main.ts";
    const outcome = await this.powershell.exec(`$a = @(${releases})
$b = ${psQuote(main)}
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $c = $_.CommandLine; $c -and $c.IndexOf($b, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and @($a | Where-Object { $c.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count -gt 0 } | ForEach-Object { $_.ProcessId }`);
    if (outcome.code !== 0) throw new TaskSchedulerError(`process_find_${outcome.failure ?? outcome.code ?? "none"}`);
    return outcome.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^\d+$/.test(l))
      .map(Number);
  }

  async killTree(pid: number): Promise<void> {
    const outcome = await this.run("taskkill", ["/PID", String(pid), "/T", "/F"], { timeoutMs: 15_000 });
    if (outcome.code !== 0 && outcome.code !== ALREADY_GONE) throw new TaskSchedulerError(`taskkill_${outcome.failure ?? outcome.code ?? "none"}`);
  }
}
