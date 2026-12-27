import { codeOf, type ShellName } from "../../../shared/signals/friction-signal.ts";
import { maskPrompt } from "./secret-mask.ts";
import { OTHER, commandChain, innerCommand, summarizeCommand, type CommandPart, type ParsedToken, type ProgramCall } from "./shell-command.ts";

/**
 * Tên lệnh cho dòng thời gian (211): cụ thể hơn nhãn của 201, vì câu hỏi ở đây là "lệnh nào ngốn thời gian", và `make verify` với
 * `make mutation` không được gộp. Tên riêng của dự án thành mã `loại#băm`; chữ thật chỉ nằm trong `PrivateNames`.
 */
export interface WorkCommand {
  readonly label: string;
  /** Test, lint, typecheck, build…: đỏ rồi sửa rồi chạy lại là vòng làm việc. */
  readonly check: boolean;
  /** Lệnh test có chỉ file hay tên test, không phải chạy cả bộ. */
  readonly partial: boolean;
  /** Mã thoát 0 có chứng minh lệnh xong tốt không (`pnpm test | tail` thì không). */
  readonly exitShown: boolean;
  /** Có lệnh khác trong cùng chuỗi: chuỗi đỏ thì chưa chắc lệnh kiểm đỏ. */
  readonly mixed: boolean;
  /** Dòng tổng kết trong output đủ để tin: đúng một chương trình test, không bị lọc dòng. */
  readonly summaryTells: boolean;
  readonly createsPullRequest: PullRequestCommand | null;
  /** Lời gọi trả về trước khi lệnh xong. */
  readonly detached: boolean;
  /** Có thể đã đổi file mà không qua tool sửa file. */
  readonly mayEdit: boolean;
  /** Chỉ để dựng server hay theo dõi file: không bao giờ "xong". */
  readonly service: boolean;
  /** Từng lệnh kiểm trong chuỗi; trống khi `check` là `false`. */
  readonly checks: readonly CheckTarget[];
}

/** Lệnh kiểm nào, chạy ở đâu, trên phần nào: chữ thô, chỉ để so hai lần chạy với nhau, không ra khỏi bộ nhớ. */
export interface CheckTarget {
  readonly base: string;
  /** Thư mục `cd` tới. */
  readonly directory: string | null;
  /** Gói được chọn (`--filter`, `-C`…). */
  readonly scope: string;
  /** File hay tên test được chọn; trống là chạy cả bộ. */
  readonly select: string;
}

export interface PullRequestCommand {
  /** `sure`: mã thoát nói lên việc tạo PR; `hidden`: phải thấy địa chỉ PR mới tin. */
  readonly how: "sure" | "hidden";
  readonly directory: string | null;
  /** Nhánh ghi rõ trong lệnh (`--head`), chữ thô. */
  readonly head: string | null;
}

export type PrivateNameKind = "make" | "script" | "task" | "agent";

const words = (s: string): ReadonlySet<string> => new Set(s.trim().split(/\s+/));

/** Chữ thật của các tên bị thay bằng mã. **Chỉ để hiện trên máy của admin**: không lưu, không log, không gửi AI. */
export class PrivateNames {
  private readonly names = new Map<string, string>();

  /** Chữ không giống một cái tên (địa chỉ, chuỗi số, khoá gõ nhầm chỗ) thì không giữ, cũng không băm: chỉ còn loại. */
  code(kind: PrivateNameKind | string, name: string): string {
    const parts = name.replace(/[-_.:/@]+/g, " ").trim();
    if (!/^[\p{L}_@.][\p{L}\p{N}_@:./-]{0,79}$/u.test(name) || name.includes("://") || maskPrompt(parts) !== parts) return kind;
    const code = `#${codeOf(name).slice(0, 8)}`;
    this.names.set(code, name);
    return `${kind}${code}`;
  }

  /** `#băm` → tên thật. Một nhãn có thể chứa nhiều mã. */
  all(): ReadonlyMap<string, string> {
    return this.names;
  }
}

const TARGETS = words("verify check test tests lint build typecheck format fmt e2e mutation coverage ci validate clean install generate gen dev start stop up down run help all");
const CHECK_TARGETS = words("verify check test tests lint build typecheck format fmt e2e mutation coverage ci validate");
const CHECK_PREFIX = /^(verify|check|tests?|lint|build|typecheck|format|fmt|e2e|mutation|coverage|ci|validate)(?=[:_.-])/;
/** Tên task của Gradle và Maven viết liền: `ktlintCheck`, `testDebugUnitTest`, `assembleDebug`. */
const JVM_CHECK = /^(?:test|check|build|lint|verify|assemble|compile)(?=[A-Z]|$)|(?:Test|Tests|Check|Lint|Detekt)$/;
const JVM_TASKS = words("test check build lint verify clean assemble compile package install bootRun run integrationTest ktlintCheck ktlintFormat detekt spotlessCheck spotlessApply jacocoTestReport pitest");
const JVM_VALUE_FLAGS = words("--tests -x --exclude-task -p --project-dir -c -b -I -P -D -s --settings -f --file -pl --projects -T --threads -l");
const MAKE_VALUE_FLAGS = words("-C -f -j -l -o -W -I --directory --file --jobs");
const PACKAGE_MANAGERS = words("npm pnpm yarn bun");
const TEST_PROGRAMS = words("vitest jest mocha ava pytest tox playwright cypress phpunit rspec");
const TEST_SUBS = words("cargo go dotnet deno turbo nx");
/** Chữ đứng sau tên chương trình test mà không thu hẹp phần được chạy. */
const TEST_VERBS = words("run test tests unit e2e . ./... :: -- test/ tests/ src/ src");
const CHECK_VALUE_FLAGS = words("-c --config --ext -p --project -f --format --max-warnings --ignore-path --cache-location --target --filter -F --parser --resolve-plugins-relative-to -o --output-file");
const DISPLAY_FLAG = /^(?:--|run|--run|--(?:reporters?|silent|verbose|quiet|color|no-color|colors|bail|coverage|no-coverage|tb|watch|watchAll|exitfirst)(?:=.*)?|-[qvsx]{1,3})$/;
const TEST_VALUE_FLAGS = words("--config -c --reporter --reporters --outputFile --project --workers --maxWorkers --pool --environment --root --dir --retries --timeout --testTimeout --cov --cov-report --tb --maxfail --durations -n -j -o -w --workspace");
const NARROWING = words("-t -k -g -m -run -p --package --testNamePattern --grep --filter --testPathPattern --tests --lf --last-failed --changed --related --onlyChanged --shard --only");
const NARROWING_PREFIX = /^(?:--(?:testNamePattern|grep|filter|testPathPattern|tests|changed|shard|package|only)=|-Dtest=|-Dit\.test=|-run=)/;
const NO_RUN = /^(?:--version|--help|-h|--list|--listTests|--collect-only|--dry-run|--showConfig|--init)$/;
const NO_RUN_SUBS: Readonly<Record<string, ReadonlySet<string>>> = { playwright: words("install install-deps codegen show-report open show-trace merge-reports"), cypress: words("open install verify info cache") };
const FIXERS = /^(?:--fix|--write|--fix-all|--unsafe-fixes|-u|--update|--updateSnapshot|--apply)$/;
const FIXER_LABEL = /(?:^| )(?:format|fmt|black|ktlintFormat|spotlessApply)(?:$| )|:fix$/;
const FORGE_GROUPS = words("pr mr issue run ci release workflow repo");
const FORGE_ACTIONS = words("create view checks merge list comment edit diff review ready status close reopen checkout watch rerun download run delete note approve");
const SERVICES = /(?:^| )(?:dev|start|up|serve|watch|preview|bootRun|storybook|logs)(?:$| |#)/;
const SCRIPT_FILE = /\.(?:sh|bash|zsh|mjs|cjs|js|ts|py|rb|ps1)$/i;
const RUNNERS = words("bash sh zsh node tsx ts-node deno bun python python3 py ruby pwsh powershell perl");
const COMPOSE_RUN_FLAGS = words("-e --env -u --user -w --workdir -v --volume -p --publish --name --entrypoint --env-from-file -l --label");
/** Chương trình tự chạy nhiều bước: dòng tổng kết của một bước không nói gì về các bước khác. */
const MANY_STEPS = /^(?:make|cmake)\b|\b(?:verify|ci|validate|check|build)\b/;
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
  const isCheck = (t: string): boolean => CHECK_TARGETS.has(t) || CHECK_PREFIX.test(t);
  const wanted = targets.some(isCheck) ? targets.filter(isCheck) : targets.slice(0, 1);
  if (wanted.length === 0) return { label: "make", check: false };
  const check = wanted.some(isCheck) && !own.args.some((t) => /^(?:-n|--dry-run|--just-print)$/.test(t.text));
  const shown = wanted.slice(0, MAX_SHOWN).map((t) => {
    if (TARGETS.has(t)) return t;
    const prefix = CHECK_PREFIX.exec(t)?.[1];
    return prefix === undefined ? null : names.code(prefix, t);
  });
  const [only] = wanted;
  return { label: shown[0] === null || shown[0] === undefined ? names.code("make", only ?? "") : `make ${shown.filter((x) => x !== null).join(" ")}`, check };
}

function jvmLabel(own: ProgramCall, names: PrivateNames): Refined {
  const tasks = positionals(own.args, JVM_VALUE_FLAGS).map((t) => t.text.split(":").at(-1) ?? "").filter((t) => t !== "");
  const task = tasks.find((t) => JVM_CHECK.test(t)) ?? tasks[0];
  if (task === undefined) return { label: own.program, check: false };
  return { label: JVM_TASKS.has(task) ? `${own.program} ${task}` : names.code(own.program, task), check: JVM_CHECK.test(task) || task === "detekt" };
}

function refine(p: Pick<CommandPart, "label" | "role" | "own">, names: PrivateNames): Refined {
  const { own } = p;
  const same = { label: p.label, check: p.role === "check" };
  if (own === null) return same;
  if (own.args.some((t) => NO_RUN.test(t.text)) || NO_RUN_SUBS[own.program]?.has(own.args[0]?.text ?? "") === true) return { ...same, check: false };
  if (own.program === "make") return makeLabel(own, names);
  if (own.program === "gh" || own.program === "glab") {
    // Chờ CI (`gh pr checks --watch`) và tạo PR là hai chuyện khác nhau.
    const [group, action] = positionals(own.args, words("-R --repo")).map((t) => t.text);
    return group !== undefined && action !== undefined && FORGE_GROUPS.has(group) && FORGE_ACTIONS.has(action) ? { ...same, label: `${own.program} ${group} ${action}` } : same;
  }
  if (/^(?:gradlew?|mvnw?)$/.test(own.program)) return jvmLabel(own, names);
  if (PACKAGE_MANAGERS.has(own.program)) {
    const script = own.args[0];
    if (script === undefined || script.quoted || /^[-<>&]/.test(script.text)) return same;
    if (p.label === `${own.program} ${script.text}`) return same;
    // `test:unit` và `test:e2e` là hai lệnh khác nhau; script tên lạ thì chỉ còn mã.
    return { label: names.code(p.label.includes(" ") && !p.label.endsWith(" run") ? p.label : own.program, script.text), check: same.check };
  }
  const script = RUNNERS.has(own.program) ? positionals(own.args).find((t) => t.text !== "") : { text: own.program, quoted: false, raw: own.program };
  if (p.label !== OTHER && !RUNNERS.has(own.program)) return same;
  if (script === undefined || !SCRIPT_FILE.test(script.text)) return same;
  return { label: names.code("script", nameOf(script)), check: same.check };
}

/** Hai dạng 201 không nhìn vào trong: `docker compose run … <lệnh>` và `yarn workspace <gói> <script>`. */
function unwrap(p: CommandPart): CommandPart {
  const { own } = p;
  if (own === null) return p;
  if (own.program === "docker" || own.program === "docker-compose") {
    const at = own.args.findIndex((t) => t.text === "run");
    if (at < 0 || (own.program === "docker" && !own.args.slice(0, at).some((t) => t.text === "compose"))) return p;
    let i = at + 1;
    while (own.args[i]?.text.startsWith("-") === true) i += COMPOSE_RUN_FLAGS.has((own.args[i] as ParsedToken).text) ? 2 : 1;
    const inner = own.args.length > i + 1 ? innerCommand(own.args.slice(i + 1)) : null;
    return inner === null || inner.label === OTHER ? p : { ...p, ...inner };
  }
  if (own.program === "yarn" && own.args[0]?.text === "workspace" && own.args.length > 2) return { ...p, ...innerCommand([{ text: "yarn", quoted: false, raw: "yarn" }, ...own.args.slice(2)]) };
  return p;
}

const isTest = (p: CommandPart): boolean => {
  const { own } = p;
  if (own === null) return false;
  if (PACKAGE_MANAGERS.has(own.program)) return /^(?:test|t|e2e)(?=$|[:_-])/.test(own.args[0]?.text ?? "");
  if (/^(?:gradlew?|mvnw?)$/.test(own.program)) return positionals(own.args, JVM_VALUE_FLAGS).some((t) => /^(?:.*:)?(?:test|integrationTest|\w+Test|verify)$/.test(t.text));
  return TEST_PROGRAMS.has(own.program) || (TEST_SUBS.has(own.program) && p.label.endsWith(" test"));
};

function isPartial(p: CommandPart): boolean {
  if (!isTest(p) || p.own === null) return false;
  const { program, args: all } = p.own;
  const args = PACKAGE_MANAGERS.has(program) ? all.slice(1) : all;
  if (args.some((t) => NARROWING.has(t.text) || NARROWING_PREFIX.test(t.text))) return true;
  if (/^(?:gradlew?|mvnw?)$/.test(program)) return false;
  // Chữ đứng ngay sau một cờ dài có thể là giá trị của cờ đó (`--foo dot`): không coi là tên file.
  return positionals(args, TEST_VALUE_FLAGS).some((t) => {
    const before = args[args.indexOf(t) - 1]?.text ?? "";
    return !TEST_VERBS.has(t.text) && !(before.startsWith("-") && before !== "--" && !before.includes("=") && !/[\\/.]/.test(t.text));
  });
}

/** `docker compose up`, `docker compose logs -f`: chạy tới khi bị dừng. */
function isComposeService({ own }: CommandPart): boolean {
  if (own === null || !/^docker(?:-compose)?$/.test(own.program)) return false;
  const has = (...flags: readonly string[]): boolean => own.args.some((t) => flags.includes(t.text));
  return (has("up") && !has("-d", "--detach", "--wait")) || (has("logs") && has("-f", "--follow"));
}

/** Bỏ chuyển hướng và các cờ chỉ đổi cách in, cách dừng. */
function chosen(args: readonly string[]): string[] {
  return args.filter((t, i) => {
    const before = args[i - 1] ?? "";
    return !/^&?\d*(?:>|<)/.test(t) && !/^&?\d*(?:>{1,2}|<)$/.test(before) && !DISPLAY_FLAG.test(t) && !(/^--(?:reporters?|tb|color)$/.test(before));
  });
}

/** Phần được chọn của một lệnh kiểm. Lệnh test chạy cả bộ, và lệnh khác không nêu file nào hay chỉ nêu `.`, thì trống. */
function selectOf(p: CommandPart, label: string): string {
  if (p.own === null || /^(?:make|gradlew?|mvnw?)$/.test(p.own.program)) return isPartial(p) ? p.raws.join(" ") : "";
  const args = PACKAGE_MANAGERS.has(p.own.program) ? p.own.args.slice(1) : p.own.args;
  // `pnpm test a.test.ts` và `pnpm test a.test.ts 2>&1 | tail` là cùng một thứ.
  if (isTest(p)) return isPartial(p) ? chosen(args.map((t) => t.raw)).sort().join(" ") : "";
  const named = new Set(label.split(" "));
  return positionals(args, CHECK_VALUE_FLAGS).map((t) => t.raw).filter((t) => !/^(?:\.\/?|\.\/\.\.\.|--|check)$/.test(t) && !named.has(t)).join(" ");
}

function pullRequestPart(p: CommandPart): PullRequestCommand | null {
  if (p.own === null) return null;
  const { program, args } = p.own;
  const [group, action] = positionals(args, words("-R --repo")).map((t) => t.text);
  const creates = (program === "gh" && group === "pr" && action === "create") || (program === "glab" && group === "mr" && action === "create");
  // `-R` là repo khác; `--web` mở trình duyệt chứ chưa tạo; sau `||` thì không biết có chạy không.
  if (!creates || p.afterOr || args.some((t) => /^(?:--help|-h|--dry-run|--web|-w|-R|--repo(?:=.*)?)$/.test(t.text))) return null;
  const flag = args.findIndex((t) => /^(?:--head|-H|--source-branch|-s)(?:=|$)/.test(t.raw));
  const head = flag < 0 ? null : args[flag]?.raw.includes("=") === true ? (args[flag]?.raw.replace(/^[^=]*=/, "") ?? "") : (args[flag + 1]?.raw ?? "");
  return { how: p.exitShown ? "sure" : "hidden", directory: p.directory, head };
}

const SCOPE_FLAGS = words("--filter -F -C --dir --prefix --cwd --workspace -w -p --project --directory -pl");
function scopeOf(tokens: readonly string[]): string {
  return tokens.flatMap((t, i) => (SCOPE_FLAGS.has(t) ? [`${t} ${tokens[i + 1] ?? ""}`] : /^--(?:filter|dir|prefix|cwd|workspace|project)=/.test(t) ? [t] : [])).join(" ");
}

export function workCommandOf(raw: string, shell: ShellName, names: PrivateNames): WorkCommand {
  const chain = commandChain(raw, shell);
  const parts = chain.parts.map(unwrap).map((p) => ({ p, r: refine(p, names) }));
  const checks = parts.filter((x) => x.r.check);
  const acting = parts.filter((x) => x.p.role !== "search" && x.p.role !== "probe");
  const shown = checks.length > 0 ? checks : acting.length > 0 ? acting : parts;
  const labels = [...new Set(shown.map((x) => x.r.label))];
  const base = chain.polls ? "sleep" : labels.length === 0 ? summarizeCommand(raw, shell).label : `${labels.slice(0, MAX_SHOWN).join(" + ")}${labels.length > MAX_SHOWN ? " + …" : ""}`;
  const marked = [...new Set(checks.map((x) => (isPartial(x.p) ? `${x.r.label} [một phần]` : x.r.label)))];
  const only = checks.length === 1 ? checks[0] : undefined;
  return {
    label: chain.polls || marked.length === 0 ? base : `${marked.slice(0, MAX_SHOWN).join(" + ")}${marked.length > MAX_SHOWN ? " + …" : ""}`,
    check: checks.length > 0,
    partial: checks.length > 0 && checks.every((x) => isPartial(x.p)),
    exitShown: shown.every((x) => x.p.exitShown),
    mixed: checks.length > 0 && parts.length > checks.length,
    // `npm test` nhiều bước mà bước sau hỏng thì npm và yarn có thể không in gì.
    summaryTells: only !== undefined && parts.length === 1 && isTest(only.p) && !/^(?:npm|yarn)$/.test(only.p.own?.program ?? "") && !only.p.filtered && !MANY_STEPS.test(only.r.label),
    createsPullRequest: parts.map((x) => pullRequestPart(x.p)).find((x) => x !== null) ?? null,
    detached: shown.some((x) => x.p.detached) && !chain.waits,
    mayEdit: chain.writes || parts.some((x) => (x.r.check ? FIXER_LABEL.test(x.r.label) || /:fix$/.test(x.p.own?.args[0]?.text ?? "") || (x.p.own?.args.some((t) => FIXERS.test(t.text)) ?? false) : x.p.role === "normal" || x.p.role === "check")),
    service: SERVICES.test(base) || parts.some((x) => isComposeService(x.p)),
    checks: checks.map((x) => ({ base: x.r.label, directory: x.p.directory, scope: scopeOf(x.p.raws), select: selectOf(x.p, x.r.label) })),
  };
}
