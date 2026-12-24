import path from "node:path";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { AppProbe, ProbeResult } from "../app-probe.port.ts";
import type { AppProcesses } from "../app-processes.port.ts";
import type { LaunchAgentDefinition } from "../domain/launch-agent.ts";
import type { TaskDefinition } from "../domain/task-definition.ts";
import type { CopyFilter, FileStat, InstallFiles } from "../install-files.port.ts";
import type { PackageEnv, PackageManager, PackageResult } from "../package-manager.port.ts";
import { DatabaseBackupError, type DatabaseBackup, type DatabaseConsolidation } from "../../../shared/ports/database-backup.port.ts";
import type { Confirm } from "../confirm.port.ts";
import type { DirLock, DirLockHandle } from "../dir-lock.port.ts";
import type { UserFolders } from "../user-folders.port.ts";
import type { ZipArchive, ZipExtractResult, ZipListResult } from "../zip-archive.port.ts";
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
  registeredAgent: LaunchAgentDefinition | null = null;
  lastRunUnknown: boolean | undefined;
  registerError: string | null = null;
  runError: string | null = null;
  unregisterError: string | null = null;
  /** Trạng thái sau `run` (mặc định chạy được). */
  stateAfterRun: TaskState = "running";
  /** Test nối để mô phỏng app bật/tắt theo task. */
  onRun: ((name: string) => void) | null = null;
  onEnd: ((name: string) => void) | null = null;
  constructor(private readonly log: OpLog = []) {}

  async query(): Promise<TaskInfo> {
    return { state: this.state, lastRunAt: this.lastRunAt, lastResult: this.lastResult, ...(this.lastRunUnknown === undefined ? {} : { lastRunUnknown: this.lastRunUnknown }) };
  }
  async register(definition: TaskDefinition | LaunchAgentDefinition): Promise<void> {
    this.log.push("task.register");
    if (this.registerError) throw new TaskSchedulerError(this.registerError);
    if ("kind" in definition) this.registeredAgent = definition;
    else this.registered = definition;
    this.state = "ready";
  }
  async run(name: string): Promise<void> {
    this.log.push(`task.run:${name}`);
    if (this.runError) throw new TaskSchedulerError(this.runError);
    this.state = this.stateAfterRun;
    this.onRun?.(name);
  }
  async end(name: string): Promise<void> {
    this.log.push(`task.end:${name}`);
    if (this.state === "running") this.state = "ready";
    this.onEnd?.(name);
  }
  async unregister(name: string): Promise<void> {
    this.log.push(`task.unregister:${name}`);
    if (this.unregisterError) throw new TaskSchedulerError(this.unregisterError);
    this.state = "missing";
    this.registered = null;
    this.registeredAgent = null;
  }
  disableError: string | null = null;
  /** (183) false = lệnh tắt không báo lỗi mà tác vụ vẫn còn bật. */
  disableWorks = true;
  async disable(name: string): Promise<void> {
    this.log.push(`task.disable:${name}`);
    if (this.disableError) throw new TaskSchedulerError(this.disableError);
    if (this.disableWorks) this.state = "disabled";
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
  /** Kết quả của `buildVersion` (test/`simulateApp` đặt). */
  version: string | null = null;
  versionCalls = 0;
  async buildVersion(): Promise<string | null> {
    this.versionCalls++;
    this.log.push("probe.version");
    return this.version;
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
  envs: Array<PackageEnv | undefined> = [];
  async install(dir: string, logFile: string, env?: PackageEnv): Promise<PackageResult> {
    this.envs.push(env);
    this.log.push("pnpm.install");
    this.calls.push(`install:${dir}`);
    this.logFiles.push(logFile);
    return this.failInstall;
  }
  async build(dir: string, logFile: string, env?: PackageEnv): Promise<PackageResult> {
    this.envs.push(env);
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
  readonly mtimes = new Map<string, number>();
  /** Quyền của file được ghi kèm `mode`. */
  readonly modes = new Map<string, number>();
  private failing: string[] = [];
  /** `pathApi`: mặc định Windows; test macOS truyền `path.posix`. */
  constructor(
    private readonly log: OpLog = [],
    private readonly p: path.PlatformPath = w,
  ) {}

  /** Đặt mtime (ISO) cho file/thư mục dựng sẵn. */
  setMtime(file: string, iso: string): void {
    this.mtimes.set(file, Date.parse(iso));
  }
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
    for (let d = this.p.dirname(file); d !== this.p.dirname(d); d = this.p.dirname(d)) this.dirs.add(d);
  }
  ensureDir(dir: string): void {
    this.guard("mkdir", dir);
    this.dirs.add(dir);
  }
  copyTree(from: string, to: string, filter: CopyFilter): void {
    this.guard("copy", to);
    this.dirs.add(to);
    for (const [file, content] of [...this.files]) {
      const rel = this.p.relative(from, file);
      if (rel === "" || rel.startsWith("..") || this.p.isAbsolute(rel)) continue;
      if (!parentsPass(rel, filter, this.p.sep)) continue;
      this.files.set(this.p.join(to, rel), content);
    }
  }
  writeText(file: string, content: string, mode?: number): void {
    this.guard("write", file);
    if (mode !== undefined) this.modes.set(file, mode);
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
    for (const f of this.files.keys()) if (this.p.dirname(f) === dir) out.add(this.p.basename(f));
    for (const d of this.dirs) if (this.p.dirname(d) === dir) out.add(this.p.basename(d));
    return [...out];
  }
  stat(p: string): FileStat | null {
    const content = this.files.get(p);
    if (content !== undefined) return { mtimeMs: this.mtimes.get(p) ?? 0, size: Buffer.byteLength(content), isFile: true };
    if (this.dirs.has(p)) return { mtimeMs: this.mtimes.get(p) ?? 0, size: 0, isFile: false };
    return null;
  }
  copyFile(from: string, to: string): void {
    this.guard("copyfile", to);
    this.files.set(to, this.readText(from));
  }
  removeFile(file: string): void {
    this.guard("removefile", file);
    this.files.delete(file);
  }
  removeTree(dir: string): void {
    this.guard("remove", dir);
    for (const f of [...this.files.keys()]) if (f === dir || f.startsWith(dir + this.p.sep)) this.files.delete(f);
    for (const d of [...this.dirs]) if (d === dir || d.startsWith(dir + this.p.sep)) this.dirs.delete(d);
  }
}

function parentsPass(rel: string, filter: CopyFilter, sep: string): boolean {
  const parts = rel.split(sep);
  for (let i = 1; i <= parts.length; i++) if (!filter(parts.slice(0, i).join(sep))) return false;
  return true;
}

/** Ngủ = đẩy đồng hồ giả tiến lên. */
export class FakeSleeper implements Sleeper {
  constructor(private readonly clock: ControllableClock) {}
  async sleep(ms: number): Promise<void> {
    this.clock.set(new Date(this.clock.now().getTime() + ms).toISOString());
  }
}

/** Zip giả: `entries` theo tên file; `files` là các file được "giải nén" vào `toDir` (đường dẫn tương đối `\`). */
export class FakeZipArchive implements ZipArchive {
  readonly listings = new Map<string, ZipListResult>();
  readonly hashes = new Map<string, string>();
  readonly extractFiles = new Map<string, Record<string, string>>();
  extractResult: ZipExtractResult = { ok: true };
  extracted: Array<{ zip: string; toDir: string }> = [];
  constructor(
    private readonly files: FakeInstallFiles,
    private readonly log: OpLog = [],
    private readonly p: path.PlatformPath = w,
  ) {}
  async list(zipFile: string): Promise<ZipListResult> {
    this.log.push(`zip.list:${zipFile}`);
    return this.listings.get(zipFile) ?? { ok: false, exitCode: 1 };
  }
  async extract(zipFile: string, toDir: string): Promise<ZipExtractResult> {
    this.log.push(`zip.extract:${toDir}`);
    this.extracted.push({ zip: zipFile, toDir });
    if (!this.extractResult.ok) return this.extractResult;
    for (const [rel, content] of Object.entries(this.extractFiles.get(zipFile) ?? {})) this.files.seed(this.p.join(toDir, rel), content);
    return { ok: true };
  }
  async sha256(file: string): Promise<string> {
    return this.hashes.get(file) ?? `sha-of-${file}`;
  }
}

export class FakeUserFolders implements UserFolders {
  downloadsDir: string | null = "C:\\Users\\u\\Downloads";
  desktopDir: string | null = "C:\\Users\\u\\Desktop";
  async downloads(): Promise<string | null> {
    return this.downloadsDir;
  }
  async desktop(): Promise<string | null> {
    return this.desktopDir;
  }
}

/** `answers` trả lần lượt (hết thì false = EOF). Ghi lại câu hỏi. */
export class FakeConfirm implements Confirm {
  answers: boolean[] = [];
  questions: string[] = [];
  constructor(private readonly log: OpLog = []) {}
  async ask(question: string): Promise<boolean> {
    this.log.push("confirm");
    this.questions.push(question);
    return this.answers.shift() ?? false;
  }
}

export class FakeDatabaseBackup implements DatabaseBackup, DatabaseConsolidation {
  /** Đường dẫn DB -> user_version; thiếu = không có file. */
  readonly versions = new Map<string, number>();
  snapshotError: string | null = null;
  restoreError: string | null = null;
  /** Lỗi chỉ ở lần gọi thứ n (1-based) của snapshot/restore. */
  snapshotErrorOnCall: Record<number, string> = {};
  restoreErrorOnCall: Record<number, string> = {};
  snapshotCalls = 0;
  restoreCalls = 0;
  snapshots: Array<{ db: string; backup: string }> = [];
  restores: Array<{ backup: string; db: string }> = [];
  constructor(private readonly log: OpLog = []) {}
  schemaVersion(dbFile: string): number | null {
    return this.versions.get(dbFile) ?? null;
  }
  snapshot(dbFile: string, backupFile: string): { schemaVersion: number } {
    this.log.push(`db.snapshot:${backupFile}`);
    const n = ++this.snapshotCalls;
    const code = this.snapshotErrorOnCall[n] ?? this.snapshotError;
    if (code) throw new DatabaseBackupError(code);
    const v = this.versions.get(dbFile);
    if (v === undefined) throw new DatabaseBackupError("missing");
    this.snapshots.push({ db: dbFile, backup: backupFile });
    this.versions.set(backupFile, v);
    return { schemaVersion: v };
  }
  restore(backupFile: string, dbFile: string): void {
    this.log.push(`db.restore:${backupFile}`);
    const n = ++this.restoreCalls;
    const code = this.restoreErrorOnCall[n] ?? this.restoreError;
    if (code) throw new DatabaseBackupError(code);
    const v = this.versions.get(backupFile);
    if (v === undefined) throw new DatabaseBackupError("missing");
    this.restores.push({ backup: backupFile, db: dbFile });
    this.versions.set(dbFile, v);
  }
  consolidateError: string | null = null;
  consolidate(dbFile: string): void {
    this.log.push(`db.consolidate:${dbFile}`);
    if (this.consolidateError) throw new DatabaseBackupError(this.consolidateError);
  }
}

/** `busy[<dir>\\<file>]` = số lần `acquire` đầu trả "busy" (Infinity = luôn bận). `held` = các khoá đang giữ. */
export class FakeDirLock implements DirLock {
  readonly busy = new Map<string, number>();
  readonly held = new Set<string>();
  acquired: string[] = [];
  constructor(
    private readonly log: OpLog = [],
    private readonly p: path.PlatformPath = w,
  ) {}
  acquire(dir: string, fileName: string): DirLockHandle | "busy" {
    const key = this.p.join(dir, fileName);
    const remaining = this.busy.get(key) ?? 0;
    if (remaining > 0 || this.held.has(key)) {
      if (remaining > 0 && remaining !== Infinity) this.busy.set(key, remaining - 1);
      this.log.push(`lock.busy:${key}`);
      return "busy";
    }
    this.log.push(`lock.acquire:${key}`);
    this.held.add(key);
    this.acquired.push(key);
    return {
      release: () => {
        if (this.held.delete(key)) this.log.push(`lock.release:${key}`);
      },
    };
  }
}
