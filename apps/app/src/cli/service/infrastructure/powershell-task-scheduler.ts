import type { LaunchAgentDefinition } from "../domain/launch-agent.ts";
import type { TaskDefinition } from "../domain/task-definition.ts";
import { psQuote } from "../domain/task-definition.ts";
import { TaskSchedulerError, type TaskInfo, type TaskScheduler, type TaskState } from "../task-scheduler.port.ts";
import type { PowerShell } from "./powershell.ts";
import type { ProcessOutcome } from "./run-process.ts";

/** Phân loại lỗi thành mã ngắn: không chứa đường dẫn hay nội dung stderr thô. */
export function classifySchedulerFailure(outcome: ProcessOutcome): string {
  if (outcome.failure === "not_found") return "powershell_not_found";
  if (outcome.failure) return outcome.failure;
  const text = `${outcome.stderr}\n${outcome.stdout}`;
  if (/access is denied|0x80070005|UnauthorizedAccess/i.test(text)) return "access_denied";
  const hex = /0x[0-9a-f]{8}/i.exec(text);
  if (hex) return hex[0].toLowerCase();
  return `exit_${outcome.code ?? "none"}`;
}

function mapState(raw: string): TaskState {
  const s = raw.trim().toLowerCase();
  if (s === "running" || s === "queued") return "running";
  if (s === "disabled") return "disabled";
  return "ready";
}

/** Task Scheduler qua PowerShell `ScheduledTasks` (ADR-0026). Script ngắn, tên task đi qua `psQuote`. */
export class PowerShellTaskScheduler implements TaskScheduler {
  constructor(private readonly powershell: PowerShell) {}

  private async exec(script: string): Promise<string> {
    const outcome = await this.powershell.exec(script);
    if (outcome.code !== 0) throw new TaskSchedulerError(classifySchedulerFailure(outcome));
    return outcome.stdout;
  }

  async query(name: string): Promise<TaskInfo> {
    const n = psQuote(name);
    const out = await this.exec(`$t = Get-ScheduledTask -TaskName ${n} -ErrorAction SilentlyContinue
if (-not $t) { 'missing'; exit 0 }
$i = Get-ScheduledTaskInfo -TaskName ${n}
$last = ''
if ($i.LastRunTime -and $i.LastRunTime.Year -ge 2000) { $last = $i.LastRunTime.ToUniversalTime().ToString('o') }
"$($t.State)|$last|$($i.LastTaskResult)"`);
    const line = out.split(/\r?\n/).map((l) => l.trim()).find((l) => l !== "") ?? "";
    if (line === "missing") return { state: "missing", lastRunAt: null, lastResult: null };
    const [state = "", last = "", result = ""] = line.split("|");
    if (state === "") throw new TaskSchedulerError("bad_output");
    const parsedResult = result.trim() === "" ? NaN : Number(result);
    const lastMs = last === "" ? NaN : Date.parse(last);
    return {
      state: mapState(state),
      lastRunAt: Number.isNaN(lastMs) ? null : new Date(lastMs).toISOString(),
      lastResult: Number.isFinite(parsedResult) ? parsedResult : null,
    };
  }

  async register(d: TaskDefinition | LaunchAgentDefinition): Promise<void> {
    if ("kind" in d) throw new TaskSchedulerError("bad_definition");
    const s = d.settings;
    await this.exec(`$a = New-ScheduledTaskAction -Execute ${psQuote(d.action.execute)} -Argument ${psQuote(d.action.arguments)} -WorkingDirectory ${psQuote(d.action.workingDirectory)}
$t = New-ScheduledTaskTrigger -AtLogOn -User ${psQuote(d.trigger.user)}
$t.Delay = 'PT${d.trigger.delaySeconds}S'
$p = New-ScheduledTaskPrincipal -UserId ${psQuote(d.principal.user)} -LogonType ${d.principal.logonType} -RunLevel ${d.principal.runLevel}
$s = New-ScheduledTaskSettingsSet -MultipleInstances ${s.multipleInstances} -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName ${psQuote(d.name)} -Action $a -Trigger $t -Principal $p -Settings $s -Force | Out-Null`);
  }

  async run(name: string): Promise<void> {
    await this.exec(`Start-ScheduledTask -TaskName ${psQuote(name)}`);
  }

  async end(name: string): Promise<void> {
    await this.exec(`Stop-ScheduledTask -TaskName ${psQuote(name)} -ErrorAction SilentlyContinue`);
  }

  async unregister(name: string): Promise<void> {
    await this.exec(`Unregister-ScheduledTask -TaskName ${psQuote(name)} -Confirm:$false -ErrorAction SilentlyContinue`);
  }

  async disable(name: string): Promise<void> {
    await this.exec(`Disable-ScheduledTask -TaskName ${psQuote(name)} | Out-Null`);
  }
}
