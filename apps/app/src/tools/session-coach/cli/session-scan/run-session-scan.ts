import { ExtractSignals, type ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import { ReadSessionSource } from "../../contexts/session-reading/application/read-session-source.ts";
import { parseSessionSource, type SessionSource } from "../../contexts/session-reading/domain/session-source.ts";
import type { DistroStatus } from "../../shared/ports/distro-status.port.ts";
import { SessionFileError, type SessionFiles } from "../../shared/ports/session-files.port.ts";
import { codeOf } from "../../shared/signals/friction-signal.ts";
import { hookSettingHelp, type HookSetting } from "./hook-setting.ts";
import { pathHelp } from "./path-help.ts";
import { renderSamples, renderSignals } from "./sample-file.ts";
import type { ScanOutput } from "./scan-output.ts";
import { parseSessionScanArgv, USAGE, type SessionScanArgs } from "./session-scan-input.ts";
import { line, reportLines } from "./session-scan-line.ts";
import { signalLines } from "./signal-line.ts";

export interface Sink {
  write(chunk: string): void;
}

/**
 * Lệnh đo `session-scan` (200, 201). Thuần theo deps để test: không đọc `process`, không đọc stdin; chỉ ghi file qua `output`, khi người
 * chạy yêu cầu.
 * Exit: 0 xong, 1 lỗi hoặc một phần, 2 sai cách dùng hoặc đường dẫn bị từ chối, 130 Ctrl+C.
 */
export interface RunSessionScanOptions {
  readonly argv: readonly string[];
  /** `process.platform`. */
  readonly platform: string;
  readonly stdout: Sink;
  readonly stderr: Sink;
  readonly files: SessionFiles;
  readonly distros: DistroStatus;
  readonly output: ScanOutput;
  /** Câu nhận biết "hook đã chạy lệnh hộ" mà người dùng khai trên máy mình. */
  readonly hookSetting: () => Promise<HookSetting>;
  /** Mốc ms đơn điệu. */
  readonly now: () => number;
  /** Giờ thật, epoch ms. */
  readonly today: () => number;
  readonly signal: AbortSignal;
}

const DAY_MS = 86_400_000;
const PROGRESS_EVERY_MS = 5_000;

export async function runSessionScan(o: RunSessionScanOptions): Promise<number> {
  const args = parseSessionScanArgv(o.argv);
  if (args.kind === "help") {
    o.stdout.write(USAGE);
    return 0;
  }
  if (args.kind === "usage") {
    o.stderr.write(USAGE);
    return 2;
  }
  if (args.kind === "delete") return deleteSamples(o);
  // Kiểm hết mọi đường dẫn trước khi chạm hệ file cho bất kỳ nguồn nào.
  const sources: SessionSource[] = [];
  let rejected = false;
  for (const [i, raw] of args.paths.entries()) {
    const r = parseSessionSource(raw, o.platform);
    if (r.ok) {
      sources.push(r.source);
      if (r.repaired) o.stdout.write(line("PATH_REPAIRED", `index=${i + 1}`, "reason=leading_separator"));
    } else {
      rejected = true;
      o.stdout.write(line("PATH_REJECTED", `index=${i + 1}`, `reason=${r.reason}`));
      o.stderr.write(pathHelp(i + 1, r.reason, o.platform));
    }
  }
  if (rejected) return 2;
  // Đọc một nguồn lớn mất hàng chục giây: file khai sai thì báo ngay, đừng để người chạy nhận số sai rồi mới biết.
  const setting = await o.hookSetting();
  if (setting.status === "invalid") {
    o.stdout.write(line("HOOK_SETTING", "status=invalid", `reason=${setting.reason}`));
    o.stderr.write(hookSettingHelp(setting.reason));
    return 2;
  }
  const hookRules = setting.status === "ok" ? setting.rules : [];
  o.stdout.write(line("HOOK_SETTING", `status=${setting.status}`, `rules=${hookRules.length}`));

  const started = o.now();
  const deadline = started + args.maxMinutes * 60_000;
  const reader = new ReadSessionSource(o.files, o.now);
  const extractor = new ExtractSignals(reader);
  let good = 0;
  let stopped = false;
  for (const [i, source] of sources.entries()) {
    const label = `s${i + 1}`;
    if (stopped) {
      o.stdout.write(line("SOURCE", label, `env=${source.environment}`, "status=not_read"));
      continue;
    }
    // Hỏi trước khi đọc: đọc xong thì distro có thể đã bị đánh thức.
    if (source.distro !== null) o.stdout.write(line("DISTRO", label, `state=${await o.distros.stateOf(source.distro)}`));
    if (o.signal.aborted) return aborted(o);
    if (args.checkOnly) {
      if (await checkPath(o, reader, source, label)) good++;
      if (o.signal.aborted) return aborted(o);
      continue;
    }
    let printedAt = o.now();
    const x: ExtractedSource = await extractor.run(source, {
      sinceMs: o.today() - args.days * DAY_MS,
      deadline,
      signal: o.signal,
      hookRules,
      onProgress: (done, total) => {
        if (o.now() - printedAt < PROGRESS_EVERY_MS) return;
        printedAt = o.now();
        o.stderr.write(line("PROGRESS", label, `files=${done}/${total}`));
      },
    });
    const r = x.source;
    if (r.status === "aborted" || o.signal.aborted) return aborted(o);
    o.stdout.write(line("SOURCE", label, `env=${source.environment}`, `status=${r.status}`, `days=${args.days}`));
    for (const l of reportLines(label, r)) o.stdout.write(l);
    for (const l of signalLines(label, x, args.days)) o.stdout.write(l);
    const written = await saveFiles(o, args, source, label, x);
    if (r.status === "ok" && written) good++;
    if (r.status === "deadline") stopped = true;
  }
  const ms = Math.round(o.now() - started);
  o.stdout.write(line(good === sources.length ? "OK" : "PARTIAL", `sources=${sources.length}`, `good=${good}`, `ms=${ms}`));
  return good === sources.length ? 0 : 1;
}

/**
 * Tên file theo môi trường và đường dẫn nguồn, để hai distro không đè nhau. File mẫu thêm giờ chạy, vì người dùng chấm tay trong đó: chạy
 * lại không bao giờ đè. File tín hiệu không ai sửa tay nên đè file cũ.
 */
async function saveFiles(o: RunSessionScanOptions, args: Extract<SessionScanArgs, { kind: "run" }>, source: SessionSource, label: string, x: ExtractedSource): Promise<boolean> {
  const suffix = `${source.environment}-${codeOf(source.path).slice(0, 6)}`;
  let ok = true;
  const write = async (code: string, name: string, content: string, ...parts: string[]): Promise<void> => {
    try {
      await o.output.write(name, content);
      o.stdout.write(line(code, label, "written=yes", `file=${name}`, ...parts));
    } catch {
      // Thông điệp lỗi có đường dẫn nên không in.
      ok = false;
      o.stdout.write(line(code, label, "written=no"));
    }
  };
  // Nguồn không đọc được gì thì file mẫu trống chỉ làm rối; file tín hiệu cũ cũng được giữ.
  if (x.source.sessions === 0) {
    if (args.samples || args.signals) o.stdout.write(line("SAMPLES", label, "written=no", "reason=no_sessions"));
    return true;
  }
  if (args.samples) {
    const { text, count } = renderSamples(x, source.environment, args.days);
    const stamp = new Date(o.today()).toISOString().slice(0, 19).replace(/[-:]/g, "");
    await write("SAMPLES", `samples-${suffix}-${stamp}.md`, text, `count=${count}`);
  }
  if (args.signals) await write("SIGNAL_FILE", `signals-${suffix}.json`, renderSignals(x, source.environment, args.days));
  return ok;
}

async function deleteSamples(o: RunSessionScanOptions): Promise<number> {
  try {
    o.stdout.write(line("DELETED", `files=${await o.output.clear()}`));
    return 0;
  } catch {
    o.stdout.write(line("DELETED", "status=failed"));
    return 1;
  }
}

async function checkPath(o: RunSessionScanOptions, reader: ReadSessionSource, source: SessionSource, label: string): Promise<boolean> {
  const started = o.now();
  const print = (...parts: string[]): void => o.stdout.write(line("PATH", label, `env=${source.environment}`, ...parts, `ms=${Math.round(o.now() - started)}`));
  try {
    const { projects } = await reader.projectsDir(source, { deadline: Number.POSITIVE_INFINITY, signal: o.signal });
    print(`status=${projects.length > 0 ? "ok" : "empty"}`, `projects=${projects.length}`);
    return projects.length > 0;
  } catch (e) {
    if (o.signal.aborted) return false;
    if (!(e instanceof SessionFileError)) throw e;
    print(`status=${e.code}`);
    return false;
  }
}

function aborted(o: RunSessionScanOptions): number {
  o.stdout.write(line("ABORTED"));
  return 130;
}

/** Bọc ngoài (200 AC-10, AC-12): Ctrl+C có hiệu lực ngay cả khi một thao tác file đang treo; lỗi lạ chỉ thành một mã. */
export async function runSessionScanSafely(o: RunSessionScanOptions): Promise<number> {
  const interrupted = new Promise<"interrupted">((resolve) => {
    if (o.signal.aborted) resolve("interrupted");
    o.signal.addEventListener("abort", () => resolve("interrupted"), { once: true });
  });
  let finished = false;
  const once: Sink = { write: (c) => void (finished || o.stdout.write(c)) };
  try {
    const work = runSessionScan({ ...o, stdout: once });
    work.catch(() => {});
    const r = await Promise.race([work, interrupted]);
    if (r !== "interrupted") return r;
    finished = true;
    return aborted(o);
  } catch {
    finished = true;
    o.stdout.write(line("FAIL internal"));
    return 1;
  }
}
