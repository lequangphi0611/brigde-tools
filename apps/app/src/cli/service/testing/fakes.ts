import path from "node:path";
import { ControllableClock } from "../../../test-harness/fakes.ts";
import type { AppProbe, ProbeResult } from "../app-probe.port.ts";
import type { AppProcesses } from "../app-processes.port.ts";
import type { TaskDefinition } from "../domain/task-definition.ts";
import type { CopyFilter, InstallFiles } from "../install-files.port.ts";
import type { PackageManager, PackageResult } from "../package-manager.port.ts";
import type { Sleeper } from "../sleeper.port.ts";
import { TaskSchedulerError, type TaskInfo, type TaskScheduler, type TaskState } from "../task-scheduler.port.ts";

const w = path.win32;

/** Nhật ký thứ tự các thao tác giữa nhiều fake (để test thứ tự cài). */
export type OpLog = string[];

export class FakeTaskScheduler implements TaskScheduler {
  state: TaskState = "missing";
  lastRunAt: string | null = null;
  lastResult: number | null = null;
  registered: TaskDefinition | null = null;
  registerError: string | null = null;
  runError: string | null = null;
  unregisterError: string | null = null;
  /** Trạng thái sau `run` (mặc định chạy được). */
  stateAfterRun: TaskState = "running";
  constructor(private readonly log: OpLog = []) {}

  async query(): Promise<TaskInfo> {
    return { state: this.state, lastRunAt: this.lastRunAt, lastResult: this.lastResult };
  }
  async register(definition: TaskDefinition): Promise<void> {
    this.log.push("task.register");
    if (this.registerError) throw new TaskSchedulerError(this.registerError);
    this.registered = definition;
    this.state = "ready";
  }
  async run(name: string): Promise<void> {
    this.log.push(`task.run:${name}`);
    if (this.runError) throw new TaskSchedulerError(this.runError);
    this.state = this.stateAfterRun;
  }
  async end(name: string): Promise<void> {
    this.log.push(`task.end:${name}`);
    if (this.state === "running") this.state = "ready";
  }
  async unregister(name: string): Promise<void> {
    this.log.push(`task.unregister:${name}`);
    if (this.unregisterError) throw new TaskSchedulerError(this.unregisterError);
    this.state = "missing";
    this.registered = null;
  }
}

export class FakeAppProcesses implements AppProcesses {
  pids: number[] = [];
  killed: number[] = [];
  /** Sau `end` của task thì pid còn lại (process mồ côi). Mặc định kill xoá pid. */
  killRemoves = true;
  constructor(private readonly log: OpLog = []) {}
  async find(): Promise<readonly number[]> {
    return [...this.pids];
  }
  async killTree(pid: number): Promise<void> {
    this.log.push(`kill:${pid}`);
    this.killed.push(pid);
    if (this.killRemoves) this.pids = this.pids.filter((p) => p !== pid);
  }
}

/** `script` là dãy kết quả trả lần lượt; phần tử cuối lặp mãi. `onKill`/`onEnd` do test nối để mô phỏng app tắt. */
export class FakeAppProbe implements AppProbe {
  private script: ProbeResult[];
  calls: Array<{ port: number; timeoutMs: number }> = [];
  constructor(script: ProbeResult[] = ["none"], private readonly log: OpLog = []) {
    this.script = [...script];
  }
  set(...script: ProbeResult[]): void {
    this.script = [...script];
  }
  async responds(port: number, timeoutMs: number): Promise<ProbeResult> {
    this.calls.push({ port, timeoutMs });
    this.log.push("probe");
    const next = this.script.length > 1 ? this.script.shift()! : this.script[0] ?? "none";
    return next;
  }
}

export class FakePackageManager implements PackageManager {
  failInstall: PackageResult = { ok: true };
  failBuild: PackageResult = { ok: true };
  calls: string[] = [];
  constructor(private readonly log: OpLog = []) {}
  logFiles: string[] = [];
  async install(dir: string, logFile: string): Promise<PackageResult> {
    this.log.push("pnpm.install");
    this.calls.push(`install:${dir}`);
    this.logFiles.push(logFile);
    return this.failInstall;
  }
  async build(dir: string, logFile: string): Promise<PackageResult> {
    this.log.push("pnpm.build");
    this.calls.push(`build:${dir}`);
    this.logFiles.push(logFile);
    return this.failBuild;
  }
}

/** File hệ thống trong bộ nhớ, phân tách `\` (Windows). `failOn(substr)` làm thao tác có chuỗi `<op>:<đường dẫn>` chứa `substr` ném lỗi. */
export class FakeInstallFiles implements InstallFiles {
  readonly files = new Map<string, string>();
  readonly dirs = new Set<string>();
  private failing: string[] = [];
  constructor(private readonly log: OpLog = []) {}

  failOn(substr: string): void {
    this.failing = [...this.failing, substr];
  }
  private guard(op: string, target: string): void {
    this.log.push(`${op}:${target}`);
    if (this.failing.some((f) => `${op}:${target}`.includes(f))) throw new Error(`fs_failure ${op}`);
  }
  /** Dựng sẵn cây nguồn: file (đường dẫn tuyệt đối) và các thư mục cha. */
  seed(file: string, content = ""): void {
    this.files.set(file, content);
    for (let d = w.dirname(file); d !== w.dirname(d); d = w.dirname(d)) this.dirs.add(d);
  }
  ensureDir(dir: string): void {
    this.guard("mkdir", dir);
    this.dirs.add(dir);
  }
  copyTree(from: string, to: string, filter: CopyFilter): void {
    this.guard("copy", to);
    this.dirs.add(to);
    for (const [file, content] of [...this.files]) {
      const rel = w.relative(from, file);
      if (rel === "" || rel.startsWith("..") || w.isAbsolute(rel)) continue;
      if (!parentsPass(rel, filter)) continue;
      this.files.set(w.join(to, rel), content);
    }
  }
  writeText(file: string, content: string): void {
    this.guard("write", file);
    this.files.set(file, content);
  }
  readText(file: string): string {
    const v = this.files.get(file);
    if (v === undefined) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    return v;
  }
  readTextOrNull(file: string): string | null {
    return this.files.get(file) ?? null;
  }
  exists(p: string): boolean {
    return this.files.has(p) || this.dirs.has(p);
  }
  listDir(dir: string): readonly string[] {
    const out = new Set<string>();
    for (const f of this.files.keys()) if (w.dirname(f) === dir) out.add(w.basename(f));
    return [...out];
  }
  removeTree(dir: string): void {
    this.guard("remove", dir);
    for (const f of [...this.files.keys()]) if (f === dir || f.startsWith(dir + "\\")) this.files.delete(f);
    for (const d of [...this.dirs]) if (d === dir || d.startsWith(dir + "\\")) this.dirs.delete(d);
  }
}

function parentsPass(rel: string, filter: CopyFilter): boolean {
  const parts = rel.split("\\");
  for (let i = 1; i <= parts.length; i++) if (!filter(parts.slice(0, i).join("\\"))) return false;
  return true;
}

/** Ngủ = đẩy đồng hồ giả tiến lên. */
export class FakeSleeper implements Sleeper {
  constructor(private readonly clock: ControllableClock) {}
  async sleep(ms: number): Promise<void> {
    this.clock.set(new Date(this.clock.now().getTime() + ms).toISOString());
  }
}
