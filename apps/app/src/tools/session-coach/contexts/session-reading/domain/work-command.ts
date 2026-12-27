import { codeOf, type ShellName } from "../../../shared/signals/friction-signal.ts";
import { OTHER, commandParts, summarizeCommand, type CommandPart, type ParsedToken, type ProgramCall } from "./shell-command.ts";

/**
 * Tên lệnh cho dòng thời gian (211): cụ thể hơn nhãn của 201, vì câu hỏi ở đây là "lệnh nào ngốn thời gian", và `make verify` với
 * `make mutation` không được gộp. Tên riêng của dự án thành mã `loại#băm`; chữ thật chỉ nằm trong `PrivateNames`.
 */
export interface WorkCommand {
  readonly label: string;
  /** Nhãn không kèm phần "chạy một phần", để nối các lần chạy của cùng một lệnh kiểm. */
  readonly base: string;
  /** Test, lint, typecheck, build…: đỏ rồi sửa rồi chạy lại là vòng làm việc. */
  readonly check: boolean;
  /** Lệnh test có chỉ file hay tên test, không phải chạy cả bộ. */
  readonly partial: boolean;
  /** `false`: mã thoát không nói lên lệnh kiểm xanh hay đỏ (`pnpm test | tail`). */
  readonly exitShown: boolean;
  readonly createsPullRequest: boolean;
  /** Có `&` ở cuối: trả về ngay, thời gian của lời gọi không phải thời gian chạy. */
  readonly detached: boolean;
  /** Có thể đã đổi file mà không qua tool sửa file. */
  readonly mayEdit: boolean;
}

export type PrivateNameKind = "make" | "script" | "task" | "agent";

/** Chữ thật của các tên bị thay bằng mã. **Chỉ để hiện trên máy của admin**: không lưu, không log, không gửi AI. */
export class PrivateNames {
  private readonly names = new Map<string, string>();

  code(kind: PrivateNameKind | string, name: string): string {
    const label = `${kind}#${codeOf(name).slice(0, 8)}`;
    this.names.set(label, name);
    return label;
  }

  all(): ReadonlyMap<string, string> {
    return this.names;
  }
}

const words = (s: string): ReadonlySet<string> => new Set(s.trim().split(/\s+/));
const TARGETS = words("verify check test tests lint build typecheck format fmt e2e mutation coverage ci validate clean install generate gen dev start stop up down run help all");
const CHECK_TARGETS = words("verify check test tests lint build typecheck format fmt e2e mutation coverage ci validate");
const CHECK_PREFIX = /^(verify|check|tests?|lint|build|typecheck|format|fmt|e2e|mutation|coverage|ci|validate)(?=[:_.-])/;
/** Tên task của Gradle và Maven viết liền: `ktlintCheck`, `testDebugUnitTest`, `assembleDebug`. */
const JVM_CHECK = /^(?:test|check|build|lint|verify|assemble|compile)(?=[A-Z]|$)|(?:Test|Tests|Check|Lint|Detekt)$/;
const JVM_TASKS = words("test check build lint verify clean assemble compile package install bootRun run integrationTest ktlintCheck ktlintFormat detekt spotlessCheck spotlessApply jacocoTestReport pitest");
const MAKE_VALUE_FLAGS = words("-C -f -j -l -o -W -I --directory --file --jobs");
const TEST_PROGRAMS = words("vitest jest mocha ava pytest tox playwright cypress phpunit rspec");
const TEST_SUBS = words("cargo go dotnet deno");
/** Chữ đứng sau tên chương trình test mà không phải tên file. */
const TEST_VERBS = words("run test tests watch related unit e2e . ./... :: --");
const NARROWING = words("-t -k -g -m --testNamePattern --grep --filter --testPathPattern --run");
const SCRIPT_FILE = /\.(?:sh|bash|zsh|mjs|cjs|js|ts|py|rb|ps1)$/i;
const RUNNERS = words("bash sh zsh node tsx ts-node deno bun python python3 py ruby pwsh powershell perl");
const MAX_SHOWN = 3;

/** Chữ thường, như tên chương trình ở `shell-command.ts`: gọi thẳng hay qua `bash` đều ra một tên. */
const nameOf = (t: ParsedToken): string => (t.text.split(/[\\/]/).at(-1) ?? "").toLowerCase();

/** Bỏ chuyển hướng (`2>&1`, `> log.txt`) và cờ; cờ có giá trị rời thì bỏ luôn giá trị. */
function positionals(args: readonly ParsedToken[], valueFlags: ReadonlySet<string> = new Set()): readonly ParsedToken[] {
  const out: ParsedToken[] = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i] as ParsedToken;
    if (/^&?\d*>{1,2}$/.test(t.text) || t.text === "<") i++;
    else if (/[<>]/.test(t.text) || t.text === "&" || (t.text.startsWith("-") && t.text !== "--")) {
      if (valueFlags.has(t.text)) i++;
    } else if (!/^[A-Za-z_]\w*=/.test(t.text)) out.push(t);
  }
  return out;
}

interface Refined {
  readonly label: string;
  readonly check: boolean;
}

function makeLabel(own: ProgramCall, names: PrivateNames): Refined {
  const targets = positionals(own.args, MAKE_VALUE_FLAGS).map((t) => t.text).filter((t) => t !== "");
  const target = targets.find((t) => CHECK_TARGETS.has(t) || CHECK_PREFIX.test(t)) ?? targets[0];
  if (target === undefined) return { label: "make", check: false };
  if (TARGETS.has(target)) return { label: `make ${target}`, check: CHECK_TARGETS.has(target) };
  const prefix = CHECK_PREFIX.exec(target)?.[1];
  return prefix === undefined ? { label: names.code("make", target), check: false } : { label: names.code(`make ${prefix}`, target), check: true };
}

function jvmLabel(own: ProgramCall, names: PrivateNames): Refined {
  const tasks = positionals(own.args).map((t) => t.text.split(":").at(-1) ?? "").filter((t) => t !== "");
  const task = tasks.find((t) => JVM_CHECK.test(t)) ?? tasks[0];
  if (task === undefined) return { label: own.program, check: false };
  return { label: JVM_TASKS.has(task) ? `${own.program} ${task}` : names.code(own.program, task), check: JVM_CHECK.test(task) || task === "detekt" };
}

function refine(p: CommandPart, names: PrivateNames): Refined {
  const { own } = p;
  const same = { label: p.label, check: p.role === "check" };
  if (own === null) return same;
  if (own.program === "make" || own.program === "cmake") return own.program === "make" ? makeLabel(own, names) : same;
  if (/^(?:gradlew?|mvnw?)$/.test(own.program)) return jvmLabel(own, names);
  if (/^(?:npm|pnpm|yarn|bun)$/.test(own.program)) {
    const script = own.args[0];
    if (script === undefined || script.quoted || /^[-<>&]/.test(script.text)) return same;
    if (p.label === `${own.program} ${script.text}`) return same;
    // `test:unit` và `test:e2e` là hai lệnh khác nhau; script tên lạ thì chỉ còn mã.
    return { label: names.code(p.label.includes(" ") && !p.label.endsWith(" run") ? p.label : own.program, script.text), check: same.check };
  }
  const script = RUNNERS.has(own.program) ? positionals(own.args).find((t) => t.text !== "") : { text: own.program, quoted: false };
  if (p.label !== OTHER && !RUNNERS.has(own.program)) return same;
  if (script === undefined || !SCRIPT_FILE.test(script.text)) return same;
  return { label: names.code("script", nameOf(script)), check: same.check };
}

function isPartial(p: CommandPart): boolean {
  const { own } = p;
  if (own === null) return false;
  const pm = /^(?:npm|pnpm|yarn|bun)$/.test(own.program);
  if (!TEST_PROGRAMS.has(own.program) && !(TEST_SUBS.has(own.program) && p.label.endsWith(" test")) && !(pm && /^(?:test|t|e2e)(?=$|[:_-])/.test(own.args[0]?.text ?? ""))) return false;
  const args = pm ? own.args.slice(1) : own.args;
  if (args.some((t) => NARROWING.has(t.text) || /^--(?:testNamePattern|grep|filter|testPathPattern)=/.test(t.text))) return true;
  // Chữ đứng ngay sau một cờ dài có thể là giá trị của cờ đó (`--reporter dot`): không coi là tên file.
  return positionals(args).some((t) => {
    const before = args[args.indexOf(t) - 1]?.text ?? "";
    return !TEST_VERBS.has(t.text) && !(before.startsWith("-") && before !== "--" && !before.includes("=") && !/[\\/.]/.test(t.text));
  });
}

function opensPullRequest(p: CommandPart): boolean {
  if (p.own === null) return false;
  const [group, action] = positionals(p.own.args, words("-R --repo")).map((t) => t.text);
  const creates = (p.own.program === "gh" && group === "pr" && action === "create") || (p.own.program === "glab" && group === "mr" && action === "create");
  return creates && !p.own.args.some((t) => /^(?:--help|-h|--dry-run|--web|-w)$/.test(t.text));
}

/** `sed -i …`, `cat <<EOF > a.ts`: lệnh xem nhưng có ghi. */
function writesFile(p: CommandPart): boolean {
  const args = p.own?.args.map((t) => t.text) ?? [];
  return args.some((t, i) => (p.own?.program === "sed" && /^-[a-z]*i/.test(t)) || (/^>{1,2}/.test(t) && !/\/dev\/null/.test(t + (args[i + 1] ?? ""))));
}

export function workCommandOf(raw: string, shell: ShellName, names: PrivateNames): WorkCommand {
  const parts = commandParts(raw, shell).map((p) => ({ p, r: refine(p, names) }));
  const checks = parts.filter((x) => x.r.check);
  const acting = parts.filter((x) => x.p.role !== "search" && x.p.role !== "probe");
  const shown = checks.length > 0 ? checks : acting.length > 0 ? acting : parts;
  const labels = [...new Set(shown.map((x) => x.r.label))];
  const base = labels.length === 0 ? summarizeCommand(raw, shell).label : `${labels.slice(0, MAX_SHOWN).join(" + ")}${labels.length > MAX_SHOWN ? " + …" : ""}`;
  const partial = checks.length > 0 && checks.every((x) => isPartial(x.p));
  return {
    label: partial ? `${base} [một phần]` : base,
    base,
    check: checks.length > 0,
    partial,
    exitShown: checks.every((x) => x.p.exitShown),
    createsPullRequest: parts.some((x) => opensPullRequest(x.p)),
    detached: /(?<!&)&\s*$/.test(raw.slice(-200)),
    mayEdit: parts.some((x) => !x.r.check && (x.p.role === "normal" || writesFile(x.p))),
  };
}
