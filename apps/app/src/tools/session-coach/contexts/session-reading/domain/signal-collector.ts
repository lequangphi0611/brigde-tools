import {
  SIGNAL_VERSION,
  codeOf,
  projectCode,
  type FrictionSignal,
  type MaskedText,
  type ProjectCode,
  type PromptSignal,
  type RefusedCallPattern,
  type RefusedCallSignal,
  type RepeatedPromptPattern,
  type ShellCommandCount,
  type ShellErrorKind,
  type ShellErrorPattern,
  type ShellErrorSignal,
  type ShellName,
  type SignalReport,
} from "../../../shared/signals/friction-signal.ts";
import { tellingLine } from "./output-line.ts";
import { groupPrompts } from "./prompt-groups.ts";
import { normalizePrompt, type NormalizedPrompt } from "./prompt-text.ts";
import { maskHookLine, maskOutputLine, maskPrompt } from "./secret-mask.ts";
import { MULTI, OTHER, summarizeCommand, type CommandSummary } from "./shell-command.ts";
import { GENERIC_KINDS, WITHHELD, classifyExitCode, classifyRun, exitCodeOf, isBackgrounded, shellOwnError, type ClassifiedRun, type ShellErrorClass } from "./shell-error.ts";
import type { CountedCode } from "./source-tally.ts";
import { firstLines, hookResultOf, refusalOf, type HookOutcome, type HookRunRule, type InvalidInputDetail, type RefusalReason } from "./tool-refusal.ts";
import { shellCallOf, type LineHeader, type SessionEvent } from "./transcript-line.ts";

/** Tăng khi đổi luật phân loại, danh sách chương trình, cách che hay ngưỡng gom: số trước và sau không còn so được. */
export const RULES_VERSION = 2;

export interface SignalSource {
  readonly header: LineHeader;
  readonly project: string;
  readonly file: string;
}

/** Tên thư mục dự án thô, và thư mục làm việc của chính dòng đó: session mở ở thư mục cha vẫn có thể đang làm trong dự án cần loại. */
export type IsExcluded = (where: { readonly project: string; readonly cwd: string | null }) => boolean;

export interface SkippedErrors {
  /** `hook_run`: hook chạy lệnh hộ và đỏ, thuộc loại bình thường. */
  readonly reason: "expected" | "probe" | "hook_run";
  readonly command: string;
  readonly count: number;
}

/**
 * Lỗi chưa hiểu, gom theo một dòng output đã che (201 AC-14). Chỉ để người dùng đọc trong file mẫu trên máy mình: **không** thuộc hợp đồng
 * tín hiệu, không in ra màn hình, không gửi AI.
 */
export interface UnknownGroup {
  /** `exit_code`: lệnh chạy rồi hỏng; `no_exit_code`: Claude Code trả lỗi mà không rõ vì sao; `hook`: kết quả từ hook chưa biết là gì. */
  readonly from: "exit_code" | "no_exit_code" | "hook";
  /** `silent`: lệnh không in gì; `withheld`: còn nghi có bí mật. */
  readonly text: MaskedText | "silent" | "withheld";
  readonly count: number;
  readonly sessions: number;
  readonly commands: readonly CountedCode[];
  readonly exitCodes: readonly CountedCode[];
  readonly latest: FrictionSignal;
}

export interface SignalCounts {
  readonly shell: {
    /** Kết quả lỗi của hai tool shell, mỗi id một lần. Bằng tổng `noExitCode`, `probes`, `expected` và `signals`. */
    readonly errors: number;
    /** Kết quả do Claude Code hay hook viết, không phải lệnh chạy rồi thoát; chia nhỏ ở `noExitCode` và `hooks`. */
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
  /** Cộng lại bằng `shell.noExitCode`. */
  readonly noExitCode: Readonly<Record<RefusalReason, number>>;
  /** Kết quả do hook trả về; các `HookOutcome` cộng lại bằng `noExitCode.hook`. */
  readonly hooks: Readonly<Record<HookOutcome, number>> & {
    /** Có khai câu đánh dấu không. */
    readonly rules: number;
    /** Thuộc `failed`: lệnh hook chạy hộ hỏng vì một chỗ vướng thật (vd thiếu chương trình), đã thành tín hiệu; không cộng vào `shell.signals`. */
    readonly failedSignals: number;
    /** Thuộc `blocked`: bỏ khỏi các nhóm vì quá `MAX_HOOK_TEXTS` câu khác nhau. */
    readonly ungrouped: number;
  };
  /** Chia nhỏ `shell.unclassified`, để biết nhóm chưa hiểu gồm những gì mà không phải in chữ. */
  readonly unclassified: { readonly silent: number; readonly multi: number; readonly other: number; readonly exit1: number; readonly exit2: number };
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
  /** Câu đã che của từng nhóm bị từ chối (theo `id`), để nhận ra nhóm trong file mẫu. Không thuộc hợp đồng. */
  readonly refusalTexts: ReadonlyMap<string, readonly MaskedText[]>;
  readonly unknown: readonly UnknownGroup[];
}

export interface CollectorOptions {
  readonly isExcluded?: IsExcluded;
  readonly hookRules?: readonly HookRunRule[];
}

type ResultRecord = FrictionSignal & {
  readonly toolUseId: string;
  readonly isError: boolean;
  readonly exitCode: number | null;
  readonly backgrounded: boolean;
  /** Phân loại theo từng shell, vì lời gọi có thể tới sau kết quả. */
  readonly byShell: Readonly<Record<ShellName, ClassifiedRun>> | null;
  readonly hiddenIn: readonly ShellName[];
  readonly refusal: RefusalRecord | null;
  /** Dòng nói lên lỗi, đã che; chỉ có khi chưa hiểu lỗi. */
  readonly telling: UnknownGroup["text"] | null;
};

interface RefusalRecord {
  readonly reason: RefusalReason;
  readonly detail: InvalidInputDetail | null;
  /** Chỉ có khi `reason` là `hook`. */
  readonly outcome: HookOutcome | null;
  readonly excerpt: MaskedText | null;
  /** Chữ đã chuẩn hoá để gom câu hook chặn. */
  readonly key: NormalizedPrompt;
}

interface PromptRecord extends PromptSignal {
  readonly prompt: NormalizedPrompt;
  readonly viaSdk: boolean;
}

/** Câu của hook thường nói đủ ý ở đầu; phần sau là output hay danh sách đổi theo từng lần. */
const HOOK_TEXT_CHARS = 200;
/** So từng cặp tốn gần bình phương số câu khác nhau, và chạy đồng bộ sau khi đọc xong. */
const MAX_HOOK_TEXTS = 1_000;
/** Script hỏng hay chưa hiểu lỗi thì cùng nhãn lệnh không có nghĩa là cùng chỗ vướng. */
const NEVER_COUNTABLE: ReadonlySet<ShellErrorKind> = new Set(["unclassified", "script_error"]);
/** Gom trong file mẫu: nhiều hơn nữa thì không ai đọc, và mỗi lỗi đều đã nằm trong số đếm. Tính riêng từng loại để câu của hook không đẩy lỗi thật ra ngoài. */
const MAX_UNKNOWN_GROUPS = 100;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TOOL_USE_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** `sessionId` trên dòng của subagent là session cha. Trống thì lấy id trong đường dẫn file. */
function sessionOf(s: SignalSource): string {
  const id = s.header.sessionId;
  if (id !== null) return id.replace(UUID, "") === "" ? id.toLowerCase() : codeOf(id);
  // `<session>.jsonl` hoặc `<session>/subagents/agent-….jsonl`: id cuối cùng trong đường dẫn.
  return s.file.match(UUID)?.at(-1)?.toLowerCase() ?? codeOf(s.file);
}

function telling(output: string): UnknownGroup["text"] {
  const line = tellingLine(output);
  return line === null ? "silent" : (maskOutputLine(line) ?? "withheld");
}

const distinct = <T>(items: readonly T[], of: (t: T) => string): number => new Set(items.map(of)).size;
const sessionsIn = (signals: readonly FrictionSignal[]): number => distinct(signals, (s) => s.session);
const newestFirst = (a: FrictionSignal, b: FrictionSignal): number => (b.at ?? "").localeCompare(a.at ?? "") || a.session.localeCompare(b.session);

/** Lỗi này có phải chuyện bình thường không (201 AC-2). `own`: chính shell báo. */
export function verdictOf(command: CommandSummary, error: ShellErrorClass, own: boolean, exitCode: number | null): "signal" | "expected" | "probe" {
  if (error.kind === "timeout") return "signal";
  if (error.kind === "path_not_found" && (command.role === "probe" || command.role === "search")) return "probe";
  if (own) return "signal";
  if (COMPARES.has(command.label) && exitCode === 1) return "expected";
  if (command.role === "check") return error.kind === "env_missing" && (error.weak === undefined || (error.weak === "absent" && command.builds)) ? "signal" : "expected";
  // Lệnh ghép có tìm kiếm mà không có câu lỗi nào rõ: mã 1 gần như luôn là "không tìm thấy".
  if (command.searches && exitCode === 1 && (error.kind === "unclassified" || GENERIC_KINDS.has(error.kind))) return "expected";
  return "signal";
}

/** Lệnh xem và tìm in ra chữ của file: câu lỗi chung chung trong đó không nói gì về chính lệnh. */
function fitCommand(command: CommandSummary, run: ClassifiedRun, exitCode: number | null): ClassifiedRun {
  return (command.role === "probe" || command.role === "search") && GENERIC_KINDS.has(run.error.kind) ? classifyExitCode(exitCode) : run;
}
/** Mã 1 là "có khác nhau", và phần in ra là nội dung file. */
const COMPARES: ReadonlySet<string> = new Set(["diff", "git diff", "cmp", "comm"]);

/** Khoá gom (201 AC-5): tên khi loại lỗi có tên, vì cách sửa như nhau dù lệnh nào gọi; không có thì nhãn lệnh. */
function patternKey(kind: ShellErrorKind, error: ShellErrorClass, command: string): Pick<ShellErrorPattern, "subject" | "command" | "detail" | "countable"> {
  if (kind === "env_missing" || kind === "command_not_found") return { subject: error.subject, command: null, detail: null, countable: error.subject !== WITHHELD };
  if (kind === "shell_syntax") return { subject: null, command: null, detail: error.detail, countable: true };
  return { subject: null, command, detail: null, countable: !NEVER_COUNTABLE.has(kind) && command !== OTHER && command !== MULTI };
}

function hookKey(text: string): NormalizedPrompt {
  const head = text.slice(0, HOOK_TEXT_CHARS);
  const plain = head.toLowerCase().replace(/\S*[\\/]\S*/g, " ").replace(/\d+/g, "0").replace(/\s+/g, " ").trim();
  return normalizePrompt(head) ?? { text: plain, length: plain.length, negated: false };
}

function counted(items: readonly string[]): readonly CountedCode[] {
  const n = new Map<string, number>();
  for (const i of items) n.set(i, (n.get(i) ?? 0) + 1);
  return [...n].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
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
  private readonly hookRules: readonly HookRunRule[];

  /** Loại trừ ở đây, trước khi gom, thì không dấu vết nào của dự án ra ngoài. */
  constructor(o: CollectorOptions = {}) {
    this.isExcluded = o.isExcluded ?? (() => false);
    this.hookRules = o.hookRules ?? [];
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
    const refusal = e.isError && exit === null ? this.refusalRecord(e.text) : null;
    // Hook chạy lệnh hộ và đỏ: output nằm trong câu trả về, xét như một lệnh đỏ bình thường.
    const run = exit ?? (refusal?.outcome === "failed" ? { code: null, rest: refusal.rest } : null);
    const byShell = run === null ? null : { bash: classifyRun(run, "bash"), powershell: classifyRun(run, "powershell") };
    // Loại chung chung cũng giữ một dòng: chưa biết lệnh nên chưa biết có dùng loại đó không (`fitCommand`).
    const unclear = byShell !== null && shells.some((s) => byShell[s].error.kind === "unclassified" || GENERIC_KINDS.has(byShell[s].error.kind));
    this.results.set(e.toolUseId, {
      ...signal,
      toolUseId: e.toolUseId,
      isError: e.isError,
      exitCode: exit?.code ?? null,
      backgrounded,
      byShell,
      hiddenIn,
      refusal: refusal?.record ?? null,
      telling: unclear && run !== null ? telling(run.rest) : refusal?.reason === "other" ? telling(e.text) : refusal?.outcome === "unclear" || refusal?.outcome === "unsorted" ? (refusal.excerpt ?? "withheld") : null,
    });
  }

  /** `rest` là chữ thô, chỉ để phân loại ngay; `record` là phần được giữ. */
  private refusalRecord(output: string): { readonly record: RefusalRecord; readonly reason: RefusalReason; readonly outcome: HookOutcome | null; readonly excerpt: MaskedText | null; readonly rest: string } {
    const { reason, detail, text } = refusalOf(output);
    const hook = reason === "hook" ? hookResultOf(text, this.hookRules) : null;
    const outcome = hook?.outcome ?? null;
    // Câu xin quyền chép lại cả lệnh nên không giữ. Câu của hook thì cần để nhận ra nhóm, nhưng chỉ một dòng: phần sau có thể là output của
    // lệnh hook chạy hộ, kể cả khi bị xếp nhầm là chặn vì khai thiếu câu đánh dấu.
    const excerpt = outcome === "blocked" || outcome === "unclear" || outcome === "unsorted" ? maskHookLine({ line: hook?.line ?? "", around: firstLines(text).join("\n") }) : null;
    return { record: { reason, detail, outcome, excerpt, key: hookKey(outcome === "blocked" ? (hook?.line ?? "") : "") }, reason, outcome, excerpt, rest: hook?.rest ?? "" };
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
    const refused = this.refusedPatterns(toolUseIds);
    const prompts = this.promptPatterns();
    const shellCommands: ShellCommandCount[] = [...this.commandCounts.values()].sort((a, b) => (a.day ?? "").localeCompare(b.day ?? "") || a.project.localeCompare(b.project) || a.shell.localeCompare(b.shell));
    return {
      report: { version: SIGNAL_VERSION, rulesVersion: RULES_VERSION, owner: "admin", shellCommands, patterns: [...shell.patterns, ...refused.patterns, ...prompts.patterns] },
      counts: { ...shell.counts, hooks: { ...shell.counts.hooks, ungrouped: refused.ungrouped }, prompts: { ...this.n, ...prompts.counts } },
      toolUseIds,
      refusalTexts: refused.texts,
      unknown: this.unknownGroups(toolUseIds),
    };
  }

  /** Kết quả lỗi của tool shell, kèm lời gọi; kết quả của tool khác không ra khỏi đây. */
  private *shellFailures(): Generator<readonly [ResultRecord, { readonly shell: ShellName; readonly command: CommandSummary }]> {
    for (const r of this.results.values()) {
      const call = this.calls.get(r.toolUseId);
      if (call !== undefined && r.isError) yield [r, call];
    }
  }

  private remember(signal: FrictionSignal, r: ResultRecord, ids: Map<FrictionSignal, string>): void {
    if (TOOL_USE_ID.test(r.toolUseId)) ids.set(signal, r.toolUseId);
  }

  private refusedPatterns(toolUseIds: Map<FrictionSignal, string>): { readonly patterns: RefusedCallPattern[]; readonly texts: ReadonlyMap<string, readonly MaskedText[]>; readonly ungrouped: number } {
    type Item = { readonly signal: RefusedCallSignal; readonly excerpt: MaskedText | null };
    type Draft = Pick<RefusedCallPattern, "by" | "detail" | "shell" | "command" | "countable"> & { readonly items: readonly Item[] };
    const byKey = new Map<string, Draft & { readonly items: Item[] }>();
    const blocked: Record<ShellName, Array<{ readonly prompt: NormalizedPrompt; readonly item: Item }>> = { bash: [], powershell: [] };
    for (const [r, call] of this.shellFailures()) {
      if (r.refusal === null) continue;
      const { reason, detail, outcome, excerpt, key } = r.refusal;
      if (reason !== "permission" && reason !== "invalid_input" && outcome !== "blocked") continue;
      const command = call.command.label;
      const signal: RefusedCallSignal = { project: r.project, session: r.session, at: r.at, command };
      this.remember(signal, r, toolUseIds);
      const item = { signal, excerpt };
      if (reason !== "permission" && reason !== "invalid_input") {
        blocked[call.shell].push({ prompt: key, item });
        continue;
      }
      const part = reason === "permission" ? { by: reason, detail: null, command, countable: command !== OTHER && command !== MULTI } : { by: reason, detail, command: null, countable: true };
      const id = [part.by, part.detail, call.shell, part.command].join("|");
      const g = byKey.get(id);
      if (g === undefined) byKey.set(id, { ...part, shell: call.shell, items: [item] });
      else g.items.push(item);
    }
    const byNewest = (a: Item, b: Item): number => newestFirst(a.signal, b.signal);
    const drafts: Draft[] = [...byKey.values()];
    let ungrouped = 0;
    for (const shell of ["bash", "powershell"] as const) {
      const ordered = blocked[shell].sort((a, b) => byNewest(a.item, b.item));
      const { groups, overCap } = groupPrompts(ordered, MAX_HOOK_TEXTS);
      ungrouped += overCap;
      for (const items of groups) drafts.push({ by: "hook", detail: null, shell, command: null, countable: true, items });
    }
    const texts = new Map<string, readonly MaskedText[]>();
    const patterns = drafts
      .map(({ items, ...d }) => ({ ...d, items: [...items].sort(byNewest), sessions: distinct(items, (i) => i.signal.session) }))
      .sort((a, b) => Number(b.countable) - Number(a.countable) || b.sessions - a.sessions || b.items.length - a.items.length || newestFirst((a.items[0] as Item).signal, (b.items[0] as Item).signal))
      .map(({ items, ...d }, i): RefusedCallPattern => {
        const id = `r${i + 1}`;
        // Một câu trong nhóm bị giữ lại thì giữ cả nhóm, như prompt.
        if (d.by === "hook") texts.set(id, items.some((x) => x.excerpt === null) ? [] : [...new Set(items.flatMap((x) => (x.excerpt === null ? [] : [x.excerpt])))]);
        return { kind: "refused_call", id, ...d, signals: items.map((x) => x.signal) };
      });
    return { patterns, texts, ungrouped };
  }

  private unknownGroups(toolUseIds: Map<FrictionSignal, string>): readonly UnknownGroup[] {
    const groups = new Map<string, { readonly from: UnknownGroup["from"]; readonly text: UnknownGroup["text"]; readonly rows: Array<{ readonly signal: FrictionSignal; readonly command: string; readonly exitCode: number | null }> }>();
    for (const [r, call] of this.shellFailures()) {
      if (r.telling === null) continue;
      const run = r.byShell?.[call.shell];
      if (run !== undefined) {
        const { error, own } = fitCommand(call.command, run, r.exitCode);
        if (error.kind !== "unclassified" || verdictOf(call.command, error, own, r.exitCode) !== "signal") continue;
      }
      const from = run !== undefined ? "exit_code" : r.refusal?.reason === "hook" ? "hook" : "no_exit_code";
      const signal: FrictionSignal = { project: r.project, session: r.session, at: r.at };
      this.remember(signal, r, toolUseIds);
      const key = `${from}|${r.telling.toLowerCase().replace(/\d+/g, "0")}`;
      const row = { signal, command: call.command.label, exitCode: r.exitCode };
      const g = groups.get(key);
      if (g === undefined) groups.set(key, { from, text: r.telling, rows: [row] });
      else g.rows.push(row);
    }
    const kept = new Map<string, number>();
    return [...groups.values()]
      .map(({ from, text, rows }): UnknownGroup => ({
        from,
        text,
        count: rows.length,
        sessions: distinct(rows, (x) => x.signal.session),
        commands: counted(rows.map((x) => x.command)),
        exitCodes: counted(rows.flatMap((x) => (x.exitCode === null ? [] : [String(x.exitCode)]))),
        latest: rows.map((x) => x.signal).sort(newestFirst)[0] as FrictionSignal,
      }))
      .sort((a, b) => b.sessions - a.sessions || b.count - a.count || a.text.localeCompare(b.text))
      .filter(({ from }) => {
        const n = (kept.get(from) ?? 0) + 1;
        kept.set(from, n);
        return n <= MAX_UNKNOWN_GROUPS;
      });
  }

  private shellPatterns(toolUseIds: Map<FrictionSignal, string>): { readonly patterns: ShellErrorPattern[]; readonly counts: Omit<SignalCounts, "prompts"> } {
    const n = { errors: 0, noExitCode: 0, probes: 0, expected: 0, signals: 0, unclassified: 0, unnamed: 0, hidden: 0, backgrounded: 0 };
    const noExitCode: Record<RefusalReason, number> = { hook: 0, permission: 0, invalid_input: 0, user_refused: 0, cancelled: 0, other: 0 };
    const hooks = { rules: this.hookRules.length, passed: 0, failed: 0, blocked: 0, unclear: 0, unsorted: 0, failedSignals: 0, ungrouped: 0 };
    const unclassified = { silent: 0, multi: 0, other: 0, exit1: 0, exit2: 0 };
    const expectedKinds = new Map<string, number>();
    const skipped = new Map<string, { reason: SkippedErrors["reason"]; command: string; count: number }>();
    const groups = new Map<string, Omit<ShellErrorPattern, "id" | "sessions" | "signals"> & { readonly signals: ShellErrorSignal[] }>();
    for (const r of this.results.values()) {
      const call = this.calls.get(r.toolUseId);
      if (call === undefined) continue;
      if (r.backgrounded) n.backgrounded++;
      if (r.hiddenIn.includes(call.shell)) n.hidden++;
      if (!r.isError) continue;
      n.errors++;
      if (r.refusal !== null) {
        n.noExitCode++;
        noExitCode[r.refusal.reason]++;
        if (r.refusal.outcome !== null) hooks[r.refusal.outcome]++;
      }
      if (r.byShell === null) continue;
      const { error, own } = fitCommand(call.command, r.byShell[call.shell], r.exitCode);
      const byHook = r.refusal !== null;
      const verdict = verdictOf(call.command, error, own, r.exitCode);
      if (verdict !== "signal") {
        if (verdict === "probe" && !byHook) n.probes++;
        else if (!byHook) {
          n.expected++;
          expectedKinds.set(error.kind, (expectedKinds.get(error.kind) ?? 0) + 1);
        }
        const reason = byHook ? "hook_run" : verdict;
        const key = `${reason}|${call.command.label}`;
        const s = skipped.get(key);
        if (s === undefined) skipped.set(key, { reason, command: call.command.label, count: 1 });
        else s.count++;
        continue;
      }
      const signal: ShellErrorSignal = { project: r.project, session: r.session, at: r.at, command: call.command.label, exitCode: r.exitCode };
      this.remember(signal, r, toolUseIds);
      const part = patternKey(error.kind, error, call.command.label);
      if (byHook) hooks.failedSignals++;
      else {
        n.signals++;
        if (error.kind === "unclassified") {
          n.unclassified++;
          if (r.telling === "silent") unclassified.silent++;
          if (call.command.label === MULTI) unclassified.multi++;
          if (call.command.label === OTHER) unclassified.other++;
          if (r.exitCode === 1) unclassified.exit1++;
          if (r.exitCode === 2) unclassified.exit2++;
        } else if (!part.countable) n.unnamed++;
      }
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
        noExitCode,
        hooks,
        unclassified,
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
