import { LAUNCH_AGENT_LABEL, launchAgentPlist, launchAgentPlistPath, type LaunchAgentDefinition } from "../domain/launch-agent.ts";
import type { TaskDefinition } from "../domain/task-definition.ts";
import type { InstallFiles } from "../install-files.port.ts";
import type { Sleeper } from "../sleeper.port.ts";
import { TaskSchedulerError, type TaskInfo, type TaskScheduler, type TaskState } from "../task-scheduler.port.ts";
import { isLabelDisabled, parseLaunchctlPrint, type LaunchctlJob } from "./launchctl-output.ts";
import { runProcess, type ProcessOutcome, type RunProcess } from "./run-process.ts";

export interface LaunchdOptions {
  /** uid của user đang chạy: miền `gui/<uid>`. */
  readonly uid: number;
  readonly home: string;
  /** Ghi, kiểm, xoá file plist. */
  readonly files: InstallFiles;
  readonly sleeper: Sleeper;
  /** Mặc định `/bin/launchctl`. */
  readonly executable?: string;
  /** Test: đường dẫn fake-launchctl.mjs khi `executable` là node. */
  readonly prefixArgs?: readonly string[];
  readonly timeoutMs?: number;
  readonly run?: RunProcess;
}

const PLIST_MODE = 0o644;
const UNLOAD_WAIT_MS = 5_000;
const SPAWN_WAIT_MS = 2_000;
const EXIT_WAIT_MS = 2_000;
const POLL_MS = 200;

/**
 * LaunchAgent qua `launchctl` (179, ADR-0075), không shell. Chỉ quản một job `local.bridge-tools`,
 * nên tham số `name` của port không dùng tới. Không đưa stderr ra ngoài mã lỗi.
 */
export class LaunchdTaskScheduler implements TaskScheduler {
  private readonly domain: string;
  private readonly service: string;
  private readonly plist: string;

  constructor(private readonly options: LaunchdOptions) {
    this.domain = `gui/${options.uid}`;
    this.service = `${this.domain}/${LAUNCH_AGENT_LABEL}`;
    this.plist = launchAgentPlistPath(options.home);
  }

  private async launchctl(...args: string[]): Promise<ProcessOutcome> {
    const run = this.options.run ?? runProcess;
    const outcome = await run(this.options.executable ?? "/bin/launchctl", [...(this.options.prefixArgs ?? []), ...args], { timeoutMs: this.options.timeoutMs ?? 30_000 });
    if (outcome.failure) throw new TaskSchedulerError(outcome.failure === "timeout" ? "launchctl_timeout" : "launchctl_not_found");
    return outcome;
  }

  /** Job đang nạp trong phiên đồ hoạ, hoặc null. */
  private async job(): Promise<LaunchctlJob | null> {
    const outcome = await this.launchctl("print", this.service);
    return outcome.code === 0 ? parseLaunchctlPrint(outcome.stdout) : null;
  }

  private async running(): Promise<boolean> {
    return ((await this.job())?.pid ?? null) !== null;
  }

  /** Job đã được yêu cầu chạy nhưng pid có thể hiện chậm hơn mã thoát của lệnh. */
  private async runningSoon(): Promise<boolean> {
    for (let waited = 0; ; waited += POLL_MS) {
      if (await this.running()) return true;
      if (waited >= SPAWN_WAIT_MS) return false;
      await this.options.sleeper.sleep(POLL_MS);
    }
  }

  private async hasGuiSession(): Promise<boolean> {
    return (await this.launchctl("print", this.domain)).code === 0;
  }

  private failure(command: string, outcome: ProcessOutcome): TaskSchedulerError {
    return new TaskSchedulerError(`${command}_${outcome.code ?? "none"}`);
  }

  async preflight(): Promise<string | null> {
    try {
      return (await this.hasGuiSession()) ? null : "no_gui_session";
    } catch (e) {
      if (e instanceof TaskSchedulerError) return e.code;
      throw e;
    }
  }

  async query(_name: string): Promise<TaskInfo> {
    const job = await this.job();
    const state = await this.state(job);
    return { state, lastRunAt: null, lastResult: job?.lastExitCode ?? null, ...(state === "missing" ? {} : { lastRunUnknown: true }) };
  }

  private async state(job: LaunchctlJob | null): Promise<TaskState> {
    if (job && job.pid !== null) return "running";
    if (!job && !this.options.files.exists(this.plist)) return "missing";
    const disabled = await this.launchctl("print-disabled", this.domain);
    return disabled.code === 0 && isLabelDisabled(disabled.stdout, LAUNCH_AGENT_LABEL) ? "disabled" : "ready";
  }

  private async bootstrap(): Promise<ProcessOutcome> {
    return this.launchctl("bootstrap", this.domain, this.plist);
  }

  /** `bootout` có thể trả về trước khi job gỡ xong: chờ tối đa 5 giây. Trả false khi vẫn còn nạp. */
  private async bootout(): Promise<{ unloaded: boolean; outcome: ProcessOutcome }> {
    const outcome = await this.launchctl("bootout", this.service);
    for (let waited = 0; ; waited += POLL_MS) {
      if ((await this.job()) === null) return { unloaded: true, outcome };
      if (waited >= UNLOAD_WAIT_MS) return { unloaded: false, outcome };
      await this.options.sleeper.sleep(POLL_MS);
    }
  }

  async register(definition: TaskDefinition | LaunchAgentDefinition): Promise<void> {
    if (!("kind" in definition)) throw new TaskSchedulerError("bad_definition");
    const fresh = !this.options.files.exists(this.plist);
    try {
      this.options.files.writeText(this.plist, launchAgentPlist(definition), PLIST_MODE);
    } catch {
      throw new TaskSchedulerError("plist_write");
    }
    if ((await this.job()) !== null) {
      const { unloaded, outcome } = await this.bootout();
      if (!unloaded) throw this.failure("bootout", outcome);
    }
    // Cài lại là yêu cầu chạy rõ ràng của user; chỉ ở đây mới bật lại. Lỗi (nếu có) sẽ lộ ở bootstrap.
    await this.launchctl("enable", this.service);
    const outcome = await this.bootstrap();
    if (outcome.code !== 0 && (await this.job()) === null) {
      // Không để lại plist mới: lần cài sau sẽ báo already_installed, và launchd sẽ nạp nó ở lần đăng nhập kế.
      if (fresh) this.removePlist();
      throw (await this.hasGuiSession()) ? this.failure("bootstrap", outcome) : new TaskSchedulerError("no_gui_session");
    }
  }

  async run(_name: string): Promise<void> {
    let job = await this.job();
    if (job && job.pid !== null) return;
    if (!job) {
      const outcome = await this.bootstrap();
      job = await this.job();
      // RunAtLoad có thể đã chạy app; nạp được (dù báo lỗi) thì đi tiếp.
      if (job === null) {
        throw (await this.hasGuiSession()) ? this.failure("bootstrap", outcome) : new TaskSchedulerError("no_gui_session");
      }
      if (job.pid !== null) return;
    }
    const outcome = await this.launchctl("kickstart", this.service);
    if (outcome.code !== 0 && !(await this.runningSoon())) throw this.failure("kickstart", outcome);
  }

  async end(_name: string): Promise<void> {
    const outcome = await this.launchctl("kill", "SIGKILL", this.service);
    if (outcome.code !== 0) {
      if (await this.running()) throw this.failure("kill", outcome);
      return;
    }
    // Lệnh trả về trước khi launchd ghi nhận job đã dừng: chờ, để `run` ngay sau đó không tưởng job cũ còn chạy.
    try {
      for (let waited = 0; waited < EXIT_WAIT_MS && (await this.running()); waited += POLL_MS) await this.options.sleeper.sleep(POLL_MS);
    } catch {
      // đã kill được; không đọc được trạng thái thì thôi chờ, người gọi còn phải dọn process con
    }
  }

  async unregister(_name: string): Promise<void> {
    if ((await this.job()) !== null) {
      const { unloaded, outcome } = await this.bootout();
      if (!unloaded) throw this.failure("bootout", outcome);
    }
    this.removePlist();
  }

  private removePlist(): void {
    try {
      this.options.files.removeFile(this.plist);
    } catch {
      throw new TaskSchedulerError("plist_write");
    }
  }
}
