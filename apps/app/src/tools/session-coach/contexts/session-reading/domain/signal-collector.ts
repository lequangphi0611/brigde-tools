import {
  SIGNAL_VERSION,
  codeOf,
  projectCode,
  type FrictionSignal,
  type ProjectCode,
  type PromptSignal,
  type RepeatedPromptPattern,
  type ShellCommandCount,
  type ShellErrorKind,
  type ShellErrorPattern,
  type ShellErrorSignal,
  type ShellName,
  type SignalReport,
} from "../../../shared/signals/friction-signal.ts";
import { groupPrompts } from "./prompt-groups.ts";
import { normalizePrompt, type NormalizedPrompt } from "./prompt-text.ts";
import { maskPrompt } from "./secret-mask.ts";
import { MULTI, OTHER, summarizeCommand, type CommandSummary } from "./shell-command.ts";
import { WITHHELD, classifyShellError, exitCodeOf, isBackgrounded, shellOwnError, type ShellErrorClass } from "./shell-error.ts";
import type { CountedCode } from "./source-tally.ts";
import { shellCallOf, type LineHeader, type SessionEvent } from "./transcript-line.ts";

/** Tăng khi đổi luật phân loại, danh sách chương trình, cách che hay ngưỡng gom: số trước và sau không còn so được. */
export const RULES_VERSION = 1;

export interface SignalSource {
  readonly header: LineHeader;
  readonly project: string;
  readonly file: string;
}

/** Tên thư mục dự án thô, và thư mục làm việc của chính dòng đó: session mở ở thư mục cha vẫn có thể đang làm trong dự án cần loại. */
export type IsExcluded = (where: { readonly project: string; readonly cwd: string | null }) => boolean;

export interface SkippedErrors {
  readonly reason: "expected" | "probe";
  readonly command: string;
  readonly count: number;
}

export interface SignalCounts {
  readonly shell: {
    /** Kết quả lỗi của hai tool shell, mỗi id một lần. Bằng tổng `noExitCode`, `probes`, `expected` và `signals`. */
    readonly errors: number;
    /** Bị từ chối quyền hoặc bị ngắt. */
    readonly noExitCode: number;
    readonly probes: number;
    readonly expected: number;
    readonly signals: number;
    /** Thuộc `signals`: chưa hiểu lỗi. */
    readonly unclassified: number;
    /** Thuộc `signals`: biết loại lỗi, không biết của lệnh hay biến nào. */
    readonly unnamed: number;
    /** Lệnh thoát mã 0 mà shell vẫn báo lỗi (vd `lệnh | tail`); ngoài `errors`, không thành tín hiệu. */
    readonly hidden: number;
    /** Lệnh quá giờ được chuyển sang chạy nền; ngoài `signals`. */
    readonly backgrounded: number;
  };
  /** Loại lỗi đáng lẽ được gán cho phần `expected`: thấy được bộ lọc có bỏ nhầm không. */
  readonly expectedKinds: readonly CountedCode[];
  readonly prompts: {
    readonly typed: number;
    readonly viaSdk: number;
    readonly short: number;
    readonly duplicates: number;
    readonly overCap: number;
    /** Đã gom nhưng không có trích đoạn vì còn nghi có bí mật. */
    readonly withheld: number;
  };
  readonly skipped: readonly SkippedErrors[];
}

export interface Extraction {
  readonly report: SignalReport;
  readonly counts: SignalCounts;
  /** Id lời gọi tool của từng lỗi, để người dùng tìm lại trong transcript. Không thuộc hợp đồng. */
  readonly toolUseIds: ReadonlyMap<FrictionSignal, string>;
}

type ResultRecord = FrictionSignal & {
  readonly toolUseId: string;
  readonly isError: boolean;
  readonly exitCode: number | null;
  readonly backgrounded: boolean;
  /** Phân loại theo từng shell, vì lời gọi có thể tới sau kết quả. */
  readonly byShell: Readonly<Record<ShellName, { readonly all: ShellErrorClass; readonly own: boolean }>> | null;
  readonly hiddenIn: readonly ShellName[];
};

interface PromptRecord extends PromptSignal {
  readonly prompt: NormalizedPrompt;
  readonly viaSdk: boolean;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TOOL_USE_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** `sessionId` trên dòng của subagent là session cha. Trống thì lấy id trong đường dẫn file. */
function sessionOf(s: SignalSource): string {
  const id = s.header.sessionId;
  if (id !== null) return id.replace(UUID, "") === "" ? id.toLowerCase() : codeOf(id);
  // `<session>.jsonl` hoặc `<session>/subagents/agent-….jsonl`: id cuối cùng trong đường dẫn.
  return s.file.match(UUID)?.at(-1)?.toLowerCase() ?? codeOf(s.file);
}

const distinct = <T>(items: readonly T[], of: (t: T) => string): number => new Set(items.map(of)).size;
const sessionsIn = (signals: readonly FrictionSignal[]): number => distinct(signals, (s) => s.session);
const newestFirst = (a: FrictionSignal, b: FrictionSignal): number => (b.at ?? "").localeCompare(a.at ?? "") || a.session.localeCompare(b.session);

/** Lỗi này có phải chuyện bình thường không (201 AC-2). `own`: chính shell báo. */
export function verdictOf(command: CommandSummary, error: ShellErrorClass, own: boolean, exitCode: number): "signal" | "expected" | "probe" {
  if (error.kind === "timeout") return "signal";
  if (error.kind === "path_not_found" && (command.role === "probe" || command.role === "search")) return "probe";
  if (own) return "signal";
  if (command.role === "check") return error.kind === "env_missing" && (error.weak === undefined || (error.weak === "absent" && command.builds)) ? "signal" : "expected";
  // Lệnh ghép có tìm kiếm mà không có câu lỗi nào: mã 1 gần như luôn là "không tìm thấy".
  if (command.searches && exitCode === 1 && error.kind === "unclassified") return "expected";
  return "signal";
}

/** Khoá gom (201 AC-5): tên khi loại lỗi có tên, vì cách sửa như nhau dù lệnh nào gọi; không có thì nhãn lệnh. */
function patternKey(kind: ShellErrorKind, error: ShellErrorClass, command: string): Pick<ShellErrorPattern, "subject" | "command" | "detail" | "countable"> {
  if (kind === "env_missing" || kind === "command_not_found") return { subject: error.subject, command: null, detail: null, countable: error.subject !== WITHHELD };
  if (kind === "shell_syntax") return { subject: null, command: null, detail: error.detail, countable: true };
  return { subject: null, command, detail: null, countable: kind !== "unclassified" && command !== OTHER && command !== MULTI };
}

/**
 * Rút tín hiệu của **một** nguồn (201). Nhận sự kiện theo thứ tự bất kỳ, nối khi đọc xong. Chữ thô được phân loại hoặc che ngay lúc nhận;
 * chỉ prompt đã chuẩn hoá (tối đa 500 ký tự) ở lại bộ nhớ tới `finish`.
 */
export class SignalCollector {
  private readonly calls = new Map<string, { readonly shell: ShellName; readonly command: CommandSummary }>();
  private readonly results = new Map<string, ResultRecord>();
  private readonly prompts: PromptRecord[] = [];
  private readonly commandCounts = new Map<string, { day: string | null; project: ProjectCode; shell: ShellName; count: number }>();
  private readonly n = { typed: 0, viaSdk: 0, short: 0 };
  private readonly isExcluded: IsExcluded;

  /** Loại trừ ở đây, trước khi gom, thì không dấu vết nào của dự án ra ngoài. */
  constructor(isExcluded: IsExcluded = () => false) {
    this.isExcluded = isExcluded;
  }

  take(event: SessionEvent, source: SignalSource): void {
    if (event.kind !== "tool_use" && event.kind !== "tool_result" && event.kind !== "prompt") return;
    if (this.isExcluded({ project: source.project, cwd: source.header.cwd })) return;
    const at = source.header.at === null ? null : new Date(source.header.at).toISOString();
    const signal: FrictionSignal = { project: projectCode(source.project), session: sessionOf(source), at };
    if (event.kind === "prompt") return this.takePrompt(event.text, signal, source.header.entrypoint?.startsWith("sdk") === true);
    if (event.kind === "tool_result") return this.takeResult(event, signal);
    const call = shellCallOf(event);
    if (call === null || this.calls.has(event.toolUseId)) return;
    this.calls.set(event.toolUseId, { shell: call.shell, command: summarizeCommand(call.command, call.shell) });
    const day = at?.slice(0, 10) ?? null;
    const key = `${day}|${signal.project}|${call.shell}`;
    const c = this.commandCounts.get(key);
    if (c === undefined) this.commandCounts.set(key, { day, project: signal.project, shell: call.shell, count: 1 });
    else c.count++;
  }

  private takeResult(e: Extract<SessionEvent, { kind: "tool_result" }>, signal: FrictionSignal): void {
    if (this.results.has(e.toolUseId)) return;
    const shells = ["bash", "powershell"] as const;
    const hiddenIn = e.isError ? [] : shells.filter((s) => shellOwnError(e.text, s) !== null);
    const backgrounded = isBackgrounded(e.text);
    if (!e.isError && hiddenIn.length === 0 && !backgrounded) return;
    const exit = e.isError ? exitCodeOf(e.text) : null;
    const classify = (shell: ShellName) => ({ all: classifyShellError(exit?.rest ?? "", shell), own: shellOwnError(exit?.rest ?? "", shell) !== null });
    this.results.set(e.toolUseId, {
      ...signal,
      toolUseId: e.toolUseId,
      isError: e.isError,
      exitCode: exit?.code ?? null,
      backgrounded,
      byShell: exit === null ? null : { bash: classify("bash"), powershell: classify("powershell") },
      hiddenIn,
    });
  }

  private takePrompt(text: string, signal: FrictionSignal, viaSdk: boolean): void {
    this.n[viaSdk ? "viaSdk" : "typed"]++;
    const prompt = normalizePrompt(text);
    if (prompt === null) {
      this.n.short++;
      return;
    }
    this.prompts.push({ ...signal, prompt, viaSdk, excerpt: maskPrompt(text) });
  }

  finish(): Extraction {
    const toolUseIds = new Map<FrictionSignal, string>();
    const shell = this.shellPatterns(toolUseIds);
    const prompts = this.promptPatterns();
    const shellCommands: ShellCommandCount[] = [...this.commandCounts.values()].sort((a, b) => (a.day ?? "").localeCompare(b.day ?? "") || a.project.localeCompare(b.project) || a.shell.localeCompare(b.shell));
    return {
      report: { version: SIGNAL_VERSION, rulesVersion: RULES_VERSION, owner: "admin", shellCommands, patterns: [...shell.patterns, ...prompts.patterns] },
      counts: { ...shell.counts, prompts: { ...this.n, ...prompts.counts } },
      toolUseIds,
    };
  }

  private shellPatterns(toolUseIds: Map<FrictionSignal, string>): { readonly patterns: ShellErrorPattern[]; readonly counts: Omit<SignalCounts, "prompts"> } {
    const n = { errors: 0, noExitCode: 0, probes: 0, expected: 0, signals: 0, unclassified: 0, unnamed: 0, hidden: 0, backgrounded: 0 };
    const expectedKinds = new Map<string, number>();
    const skipped = new Map<string, { reason: "expected" | "probe"; command: string; count: number }>();
    const groups = new Map<string, Omit<ShellErrorPattern, "id" | "sessions" | "signals"> & { readonly signals: ShellErrorSignal[] }>();
    for (const r of this.results.values()) {
      const call = this.calls.get(r.toolUseId);
      if (call === undefined) continue;
      if (r.backgrounded) n.backgrounded++;
      if (r.hiddenIn.includes(call.shell)) n.hidden++;
      if (!r.isError) continue;
      n.errors++;
      if (r.exitCode === null || r.byShell === null) {
        n.noExitCode++;
        continue;
      }
      const { all: error, own } = r.byShell[call.shell];
      const verdict = verdictOf(call.command, error, own, r.exitCode);
      if (verdict !== "signal") {
        if (verdict === "probe") n.probes++;
        else {
          n.expected++;
          expectedKinds.set(error.kind, (expectedKinds.get(error.kind) ?? 0) + 1);
        }
        const key = `${verdict}|${call.command.label}`;
        const s = skipped.get(key);
        if (s === undefined) skipped.set(key, { reason: verdict, command: call.command.label, count: 1 });
        else s.count++;
        continue;
      }
      const signal: ShellErrorSignal = { project: r.project, session: r.session, at: r.at, command: call.command.label, exitCode: r.exitCode };
      if (TOOL_USE_ID.test(r.toolUseId)) toolUseIds.set(signal, r.toolUseId);
      const part = patternKey(error.kind, error, call.command.label);
      n.signals++;
      if (error.kind === "unclassified") n.unclassified++;
      else if (!part.countable) n.unnamed++;
      const key = [error.kind, part.detail, part.subject, call.shell, part.command].join("|");
      const g = groups.get(key);
      if (g === undefined) groups.set(key, { kind: "shell_error", error: error.kind, shell: call.shell, ...part, signals: [signal] });
      else g.signals.push(signal);
    }
    const patterns = [...groups]
      .map(([key, g]) => ({ key, g, sessions: sessionsIn(g.signals) }))
      .sort((a, b) => Number(b.g.countable) - Number(a.g.countable) || b.sessions - a.sessions || b.g.signals.length - a.g.signals.length || a.key.localeCompare(b.key))
      .map(({ g, sessions }, i): ShellErrorPattern => ({ ...g, id: `e${i + 1}`, sessions, signals: g.signals.sort(newestFirst) }));
    const byCount = (a: { count: number }, b: { count: number }): number => b.count - a.count;
    return {
      patterns,
      counts: {
        shell: n,
        expectedKinds: [...expectedKinds].map(([code, count]) => ({ code, count })).sort((a, b) => byCount(a, b) || a.code.localeCompare(b.code)),
        skipped: [...skipped.values()].sort((a, b) => byCount(a, b) || a.command.localeCompare(b.command)),
      },
    };
  }

  private promptPatterns(): { readonly patterns: RepeatedPromptPattern[]; readonly counts: Pick<SignalCounts["prompts"], "duplicates" | "overCap" | "withheld"> } {
    const seen = new Set<string>();
    let duplicates = 0;
    // Cùng chữ, cùng giờ ở hai session: lịch sử được chép sang file mới với `uuid` mới.
    const kept = [...this.prompts].sort(newestFirst).filter((p) => {
      if (p.at === null) return true;
      const key = `${p.at}|${p.prompt.text}`;
      if (seen.has(key)) {
        duplicates++;
        return false;
      }
      seen.add(key);
      return true;
    });
    let overCap = 0;
    const patterns: Array<Omit<RepeatedPromptPattern, "id">> = [];
    for (const viaSdk of [false, true]) {
      const r = groupPrompts(kept.filter((p) => p.viaSdk === viaSdk).map((p) => ({ prompt: p.prompt, item: p })));
      overCap += r.overCap;
      for (const g of r.groups) {
        if (g.length < 2) continue;
        // Một câu trong nhóm bị giữ lại thì giữ cả nhóm: câu giống nó có thể mang cùng bí mật mà không có từ khoá.
        const withhold = g.some((p) => p.excerpt === null);
        const signals = g.map((p): PromptSignal => ({ project: p.project, session: p.session, at: p.at, excerpt: withhold ? null : p.excerpt }));
        patterns.push({ kind: "repeated_prompt", viaSdk, sessions: sessionsIn(signals), signals });
      }
    }
    patterns.sort((a, b) => Number(a.viaSdk) - Number(b.viaSdk) || b.sessions - a.sessions || b.signals.length - a.signals.length || newestFirst(a.signals[0] as PromptSignal, b.signals[0] as PromptSignal));
    return { patterns: patterns.map((p, i) => ({ ...p, id: `p${i + 1}` })), counts: { duplicates, overCap, withheld: kept.filter((p) => p.excerpt === null).length } };
  }
}
