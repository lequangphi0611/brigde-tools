import type { AppProcesses } from "../app-processes.port.ts";
import { psQuote } from "../domain/task-definition.ts";
import type { PowerShell } from "./powershell.ts";
import { runProcess, type RunProcess } from "./run-process.ts";

const ALREADY_GONE = 128; // taskkill: không tìm thấy process

/** Process node của app (ADR-0026 cách dừng iii): tìm bằng `Win32_Process`, dừng cây bằng `taskkill /PID /T /F` như `kill-process-tree.ts` của core-translate. */
export class WindowsAppProcesses implements AppProcesses {
  constructor(
    private readonly powershell: PowerShell,
    private readonly run: RunProcess = runProcess,
  ) {}

  async find(installRoot: string): Promise<readonly number[]> {
    const releases = `${installRoot.replace(/[\\/]+$/, "")}\\releases\\`;
    const main = "\\apps\\app\\src\\main.ts";
    const outcome = await this.powershell.exec(`$a = ${psQuote(releases)}
$b = ${psQuote(main)}
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($a, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine.IndexOf($b, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { $_.ProcessId }`);
    if (outcome.code !== 0) throw new Error("find_failed");
    return outcome.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^\d+$/.test(l))
      .map(Number);
  }

  async killTree(pid: number): Promise<void> {
    const outcome = await this.run("taskkill", ["/PID", String(pid), "/T", "/F"], { timeoutMs: 15_000 });
    if (outcome.code !== 0 && outcome.code !== ALREADY_GONE) throw new Error(`taskkill_failed code=${outcome.code ?? "none"}`);
  }
}
