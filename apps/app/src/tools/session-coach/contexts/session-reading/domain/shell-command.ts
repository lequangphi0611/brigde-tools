import type { ShellName } from "../../../shared/signals/friction-signal.ts";

/**
 * Nhãn của một lệnh shell (201 AC-4): chỉ gồm chữ có sẵn trong các danh sách ở đây, không bao giờ chép chữ từ lệnh. Chương trình lạ là
 * `other`, vì `$TOKEN` chạy nhầm như một lệnh thì "tên chương trình" chính là bí mật.
 */
export type CommandRole = "check" | "search" | "probe" | "normal";

export interface CommandSummary {
  readonly label: string;
  /** `check`: có chạy test, lint, typecheck hay build; lỗi là chuyện thường. */
  readonly role: CommandRole;
  /** Có một lệnh tìm kiếm hay so sánh trong chuỗi: mã 1 có thể chỉ là "không tìm thấy". */
  readonly searches: boolean;
  /** Có build: thiếu biến môi trường ở đây là lỗi cấu hình thật, không phải dữ liệu của test. */
  readonly builds: boolean;
}

export const OTHER = "other";
export const MULTI = "multi";
const MAX_COMMAND_CHARS = 20_000;

const words = (s: string): ReadonlySet<string> => new Set(s.trim().split(/\s+/));

const CHECKS = words("vitest jest mocha ava pytest tox playwright cypress tsc eslint prettier biome stylelint ruff mypy pylint flake8 black phpunit rspec gradle gradlew mvn mvnw make cmake ctest ktlint detekt golangci-lint shellcheck");
const SEARCHES = words("grep egrep fgrep rg ag ack diff cmp comm test [ [[ findstr fc which where command type hash pgrep select-string test-path compare-object jq expr");
const PROBES = words("ls cat head tail stat find fd wc file du tree readlink realpath less more bat sed awk dir get-childitem get-content get-item gci gc nl od xxd");
const PLAIN = words(
  `git gh glab docker docker-compose podman kubectl helm terraform aws gcloud az node deno bun npm pnpm yarn npx corepack nvm fnm volta tsx ts-node python python3 py pip pip3 pipx uv poetry conda ruby gem bundle
   php composer java javac kotlin kotlinc sbt cargo rustc rustup go dotnet nuget swift xcodebuild gcc g++ clang psql mysql sqlite3 redis-cli mongosh prisma drizzle-kit next vite turbo nx lerna curl wget http ssh scp
   rsync tar zip unzip gzip 7z cp mv rm mkdir rmdir touch chmod chown ln tee sort uniq cut tr xargs date sleep kill pkill killall ps lsof netstat ss ping nc openssl base64 sha256sum md5sum bash sh zsh fish pwsh
   powershell cmd wsl wslpath code claude codex brew apt apt-get dpkg yum dnf apk choco scoop winget systemctl service journalctl crontab make-dir adb emulator flutter dart firebase vercel netlify supabase wrangler
   ffmpeg convert magick pandoc soffice yq fzf tmux screen watch env printenv id whoami hostname uname df free top nproc tput patch perl lua r rscript cd pushd source invoke-webrequest invoke-restmethod
   start-process stop-process get-process remove-item copy-item move-item new-item set-content add-content set-location get-command set-executionpolicy get-scheduledtask register-scheduledtask get-nettcpconnection taskkill
   tasklist schtasks reg icacls robocopy xcopy del copy move ren mklink explorer notepad`,
);
export const KNOWN_PROGRAMS: ReadonlySet<string> = new Set([...CHECKS, ...SEARCHES, ...PROBES, ...PLAIN]);

const PACKAGE_MANAGERS = words("npm pnpm yarn bun");
const PM_SUBS = words("install i ci add remove update up run exec dlx test t lint build typecheck check format dev start e2e verify publish audit dedupe approve-builds why list outdated create store link pack init generate migrate db rebuild config");
const PM_CHECKS = words("test t lint build typecheck check format e2e verify");
/** Script tự đặt tên theo khuôn quen: `test:unit`, `type-check`, `check-types`, `build-storybook`. */
const SCRIPT_CHECK = /^(test|lint|build|typecheck|type-check|check|format|e2e|verify)(?=$|[:_-])/;
const PM_VALUE_FLAGS = words("--filter -F -C --dir --prefix --cwd --workspace");
const SUBS: Readonly<Record<string, ReadonlySet<string>>> = {
  git: words("add am apply bisect blame branch checkout cherry-pick clean clone commit config describe diff fetch grep init log ls-files ls-remote merge merge-base mv pull push rebase reflog remote reset restore rev-parse revert rm show stash status submodule switch tag worktree"),
  gh: words("api auth issue pr release repo run workflow search"),
  docker: words("build compose exec images inspect logs network ps pull push rm rmi run start stop system volume"),
  cargo: words("build check clippy fmt run test add install update"),
  go: words("build fmt generate get install mod run test vet"),
  dotnet: words("add build ef format publish restore run test tool"),
  uv: words("add pip run sync tool venv"),
  poetry: words("add build install lock run update"),
  pip: words("install list show uninstall freeze"),
  prisma: words("db format generate migrate studio validate"),
  next: words("build dev lint start"),
  vite: words("build dev preview"),
  kubectl: words("apply describe exec get logs delete rollout"),
  terraform: words("apply init plan validate fmt"),
  turbo: words("run build test lint typecheck dev"),
  deno: words("run test lint fmt check task"),
};
const SUB_CHECKS = words("cargo:build cargo:check cargo:clippy cargo:fmt cargo:test go:build go:vet go:test dotnet:build dotnet:test dotnet:format next:build next:lint vite:build turbo:build turbo:test turbo:lint turbo:typecheck deno:test deno:lint deno:check deno:fmt");
const SUB_SEARCHES = words("git:diff git:grep git:merge-base git:ls-files git:show git:log");

/** Lệnh chuẩn bị: không phải thứ người ta muốn chạy, chỉ thành nhãn khi không còn gì khác. */
const SETUP = words("cd pushd popd export set unset source . echo printf sleep true : umask trap wait alias shopt mkdir for done fi esac case function local return exit measure-command catch foreach foreach-object where-object set-location write-output write-host start-sleep }");
const KEYWORDS = words("if elseif try finally then do else elif while until ! { ( & time exec nohup command sudo nice builtin");
/** Cuối chuỗi pipe chỉ để cắt gọn output: lệnh đáng nói là lệnh đứng trước. */
const FILTERS = words("tail head cat tee sort uniq cut tr wc less more sed awk nl where-object foreach-object ? % select-object measure-object out-string out-null out-file format-table format-list sort-object convertfrom-json convertto-json");
const POWERSHELL_CONDITIONS = words("if elseif while foreach switch for");
/** `{` sau các lệnh này là biểu thức lọc, không phải khối lệnh; `@{ … }` và `HEAD@{1}` cũng vậy. */
const POWERSHELL_EXPRESSIONS = words("where-object where ? select-object sort-object group-object measure-object format-table format-list");
const WRAPPERS = words("npx bunx uvx pipx env timeout xargs");

export interface ParsedToken {
  readonly text: string;
  /** Có phần nằm trong nháy: không bao giờ là tên chương trình hay lệnh con biết trước, trừ khi trùng danh sách. */
  readonly quoted: boolean;
}

/** Bỏ thân heredoc và here-string: trong đó là dữ liệu, không phải lệnh. */
function withoutHeredocs(command: string, shell: ShellName): string {
  if (shell === "powershell") return command.replace(/@(["'])[ \t]*\r?\n[\s\S]*?\n\1@/g, '""');
  if (!command.includes("<<")) return command;
  const out: string[] = [];
  let until: string | null = null;
  for (const l of command.split("\n")) {
    if (until !== null) {
      if (l.trim() === until) until = null;
      continue;
    }
    out.push(l);
    until = /(?<!<)<<-?\s*(["']?)([A-Za-z_]\w*)\1/.exec(l)?.[2] ?? null;
  }
  return out.join("\n");
}

/** Vị trí `}` khớp với `{` ở `at`, bỏ qua ngoặc nằm trong nháy; không có thì là cuối chuỗi. */
function closingBrace(s: string, at: number): number {
  let open = 0;
  for (let i = at; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === "'" || c === '"') {
      const end = s.indexOf(c, i + 1);
      if (end < 0) return s.length;
      i = end;
    } else if (c === "{") open++;
    else if (c === "}" && --open === 0) return i;
  }
  return s.length;
}

type Pipeline = ReadonlyArray<readonly ParsedToken[]>;
/** `next`: dấu nối tới chuỗi pipe sau; xuống dòng và khối `{ }` tính như `;`. */
interface Link {
  readonly pipeline: Pipeline;
  readonly next: "&&" | "||" | ";";
}

/** Tách thành các chuỗi pipe nối bằng `&&`, `||`, `;`, xuống dòng, và `{ }` ở PowerShell. Không tách trong nháy hay `$(…)`. */
export function splitCommands(raw: string, shell: ShellName): readonly Pipeline[] {
  return splitChain(raw, shell).map((l) => l.pipeline);
}

function splitChain(raw: string, shell: ShellName): readonly Link[] {
  const s = withoutHeredocs(raw.slice(0, MAX_COMMAND_CHARS), shell);
  const escape = shell === "bash" ? "\\" : "`";
  const links: Link[] = [];
  let pipeline: Array<readonly ParsedToken[]> = [];
  let current: ParsedToken[] = [];
  let text = "";
  let quoted = false;
  let started = false;
  let depth = 0;
  const endToken = (): void => {
    if (started) current.push({ text, quoted });
    text = "";
    quoted = false;
    started = false;
  };
  const endSegment = (): void => {
    endToken();
    if (current.length > 0) pipeline.push(current);
    current = [];
  };
  const endCommand = (next: Link["next"] = ";"): void => {
    endSegment();
    if (pipeline.length > 0) links.push({ pipeline, next });
    pipeline = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === escape) {
      const next = s.charAt(++i);
      if (next !== "\n") {
        text += next;
        started = true;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      for (i++; i < s.length && s.charAt(i) !== c; i++) {
        if (s.charAt(i) === escape && c === '"') i++;
      }
      quoted = true;
      started = true;
      continue;
    }
    if (c === "$" && s.charAt(i + 1) === "(") {
      depth++;
      i++;
      text += "$";
      started = true;
      continue;
    }
    if (depth > 0) {
      if (c === "(") depth++;
      else if (c === ")") depth--;
      continue;
    }
    if (c === "#" && !started) {
      while (i + 1 < s.length && s.charAt(i + 1) !== "\n") i++;
      continue;
    }
    if (c === "\n" || c === ";") endCommand();
    else if (c === "&" && s.charAt(i + 1) === "&") {
      endCommand("&&");
      i++;
    } else if (c === "|") {
      if (s.charAt(i + 1) === "|") {
        endCommand("||");
        i++;
      } else endSegment();
    } else if (shell === "powershell" && c === "{") {
      if (!started && !POWERSHELL_EXPRESSIONS.has((current[0]?.text ?? "").toLowerCase())) endCommand();
      else {
        i = closingBrace(s, i);
        started = true;
      }
    } else if (shell === "powershell" && c === "}") endCommand();
    else if (shell === "powershell" && c === "(" && POWERSHELL_CONDITIONS.has((started ? text : (current.at(-1)?.text ?? "")).toLowerCase())) {
      // Điều kiện của `if (…)`: không phải lệnh người ta muốn chạy.
      endToken();
      for (let open = 1; open > 0 && ++i < s.length; ) open += s.charAt(i) === "(" ? 1 : s.charAt(i) === ")" ? -1 : 0;
    } else if (/\s/.test(c)) endToken();
    else if (c === "(" || c === ")" || c === "{") endToken();
    else {
      text += c;
      started = true;
    }
  }
  endCommand();
  return links;
}

const programOf = (t: ParsedToken): string => (t.text.split(/[\\/]/).at(-1) ?? "").toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, "");

interface Summary {
  readonly label: string;
  readonly role: CommandRole;
  readonly setup: boolean;
  /** Chương trình quyết định nhãn và phần sau nó; với trình quản lý gói thì bắt đầu từ tên script. Chữ thô. */
  readonly own?: ProgramCall;
}
export interface ProgramCall {
  readonly program: string;
  readonly args: readonly ParsedToken[];
}
const SKIP: Summary = { label: OTHER, role: "normal", setup: true };
const plain = (label: string, role: CommandRole = "normal", own?: ProgramCall): Summary => ({ label, role, setup: false, ...(own === undefined ? {} : { own }) });

/** `uv run uv run …`: đủ sâu cho lệnh thật, không để lệnh dựng làm tràn ngăn xếp. */
const MAX_DEPTH = 5;

function summarize(tokens: readonly ParsedToken[], depth = 0): Summary {
  let i = 0;
  let wrapper: string | null = null;
  for (; i < tokens.length; i++) {
    const t = tokens[i] as ParsedToken;
    if (/^[A-Za-z_]\w*\+?=/.test(t.text)) continue;
    const p = programOf(t);
    if (KEYWORDS.has(p)) continue;
    if (WRAPPERS.has(p)) {
      wrapper = p;
      continue;
    }
    if (wrapper !== null && (t.text.startsWith("-") || (wrapper === "timeout" && /^\d+(\.\d+)?[smhd]?$/.test(t.text)))) continue;
    break;
  }
  const head = tokens[i];
  if (head === undefined) return wrapper === null ? SKIP : plain(wrapper === "npx" || wrapper === "env" || wrapper === "xargs" ? wrapper : OTHER);
  // PowerShell: gán biến, gọi thuộc tính, ép kiểu, hoặc chỉ in một chuỗi (`{ "$_" }`).
  if ((head.text.startsWith("$") && !head.quoted) || /^\[[\w.]+\]/.test(head.text) || (head.quoted && head.text === "" && i === tokens.length - 1)) return SKIP;
  const program = programOf(head);
  if (SETUP.has(program)) return { label: KNOWN_PROGRAMS.has(program) ? program : OTHER, role: "normal", setup: true };
  const rest = tokens.slice(i + 1);
  if (!KNOWN_PROGRAMS.has(program)) return plain(wrapper === "npx" ? "npx" : OTHER, "normal", { program, args: rest });
  if (PACKAGE_MANAGERS.has(program)) return packageManager(program, rest, depth);
  const inner = depth < MAX_DEPTH ? delegated(program, rest, depth) : null;
  if (inner !== null) return inner;
  const sub = rest.find((t) => !t.text.startsWith("-") && !t.quoted)?.text ?? "";
  const known = SUBS[program]?.has(sub) === true;
  const id = `${program}:${sub}`;
  const role: CommandRole = CHECKS.has(program) || (known && SUB_CHECKS.has(id)) ? "check" : SEARCHES.has(program) || (known && SUB_SEARCHES.has(id)) ? "search" : PROBES.has(program) ? "probe" : "normal";
  return plain(known ? `${program} ${sub}` : program, role, { program, args: rest });
}

const UV_VALUE_FLAGS = words("--with --python -p --extra --group --package --directory --env-file --project --with-requirements");
const DOCKER_VALUE_FLAGS = words("-w --workdir -u --user -e --env --env-file --index");

/** Chương trình chạy hộ chương trình khác: lấy tóm tắt của chương trình bên trong khi biết nó. */
function delegated(program: string, rest: readonly ParsedToken[], depth: number): Summary | null {
  const first = rest.find((t) => !t.text.startsWith("-"))?.text;
  /** Phần sau các cờ đứng ngay từ `from`; cờ thuộc `withValue` nuốt thêm một chữ. */
  const pastFlags = (from: number, withValue: ReadonlySet<string>): readonly ParsedToken[] => {
    let i = from;
    while (rest[i]?.text.startsWith("-") === true) i += withValue.has((rest[i] as ParsedToken).text) ? 2 : 1;
    return rest.slice(i);
  };
  const inside = (tokens: readonly ParsedToken[]): Summary | null => {
    const s = tokens.length === 0 ? SKIP : summarize(tokens, depth + 1);
    return s.setup || s.label === OTHER ? null : s;
  };
  if ((program === "uv" || program === "poetry") && first === "run") return inside(pastFlags(rest.findIndex((t) => t.text === "run") + 1, UV_VALUE_FLAGS));
  if (/^py(?:thon3?)?$/.test(program)) {
    const m = rest.findIndex((t) => t.text === "-m");
    if (m < 0) return null;
    return rest[m + 1]?.text === "unittest" ? plain(program, "check") : inside(rest.slice(m + 1));
  }
  if ((program === "node" || program === "tsx") && rest.some((t) => t.text === "--test")) return plain(program, "check");
  if ((program === "turbo" || program === "nx") && first === "run") {
    const task = rest.map((t) => SCRIPT_CHECK.exec(t.text)?.[1]).find((x) => x !== undefined);
    return task === undefined ? null : plain(`${program} ${task}`, "check");
  }
  if (program === "docker" || program === "docker-compose") {
    const at = rest.findIndex((t) => t.text === "exec");
    // `exec <dịch vụ> <lệnh>`; tên dịch vụ là chữ của người dùng nên bỏ qua.
    return at < 0 ? null : inside(pastFlags(at + 1, DOCKER_VALUE_FLAGS).slice(1));
  }
  return null;
}

function packageManager(program: string, args: readonly ParsedToken[], depth: number): Summary {
  let i = 0;
  const next = (): number => {
    while (i < args.length && args[i]?.text.startsWith("-") === true) i += PM_VALUE_FLAGS.has((args[i] as ParsedToken).text) ? 2 : 1;
    return i;
  };
  let t = args[next()];
  let ran = false;
  if (t?.text === "run" || t?.text === "exec" || t?.text === "dlx") {
    ran = true;
    i++;
    t = args[next()] ?? t;
  }
  if (t === undefined) return plain(program);
  const inner = programOf(t);
  if (depth < MAX_DEPTH && KNOWN_PROGRAMS.has(inner) && !PM_SUBS.has(inner)) return { ...summarize(args.slice(i), depth + 1), setup: false };
  const check = SCRIPT_CHECK.exec(t.text)?.[1];
  const sub = check ?? t.text.split(":")[0] ?? "";
  const own = { program, args: args.slice(i) };
  if (check === undefined && !PM_SUBS.has(sub)) return plain(ran ? `${program} run` : program, "normal", own);
  return plain(`${program} ${sub}`, check !== undefined || PM_CHECKS.has(sub) ? "check" : "normal", own);
}

/** Lệnh cuối của chuỗi pipe quyết mã thoát, trừ các lệnh chỉ cắt gọn output. */
function summarizePipeline(segments: Pipeline): Summary {
  const all = segments.map((tokens) => summarize(tokens));
  // `where` giữa chuỗi pipe là `Where-Object`; đứng đầu thì là lệnh tìm chương trình.
  const isFilter = (tokens: readonly ParsedToken[], i: number): boolean => tokens[0] !== undefined && (FILTERS.has(programOf(tokens[0])) || (i > 0 && programOf(tokens[0]) === "where"));
  const last = segments.map(isFilter).lastIndexOf(false);
  const main = all[Math.max(0, last)] ?? SKIP;
  // Test đỏ ở giữa chuỗi vẫn là test đỏ (`pipefail`, hay output được lọc).
  const check = all.find((s) => s.role === "check");
  // Phần còn lại của chuỗi pipe sau một khối `{ }`: chỉ toàn lệnh cắt gọn output.
  if (check === undefined && last < 0 && main.label === OTHER) return SKIP;
  return check ?? main;
}

/** Một lệnh trong chuỗi, đã bỏ các lệnh chuẩn bị. */
export interface CommandPart {
  readonly label: string;
  readonly role: CommandRole;
  readonly own: ProgramCall | null;
  /** Mã thoát của cả chuỗi có nói lên phần này xanh hay đỏ không; `pnpm test | tail`, `pnpm test; echo xong` thì không. */
  readonly exitShown: boolean;
}

export function commandParts(raw: string, shell: ShellName): readonly CommandPart[] {
  const links = splitChain(raw, shell);
  const tokens = links.flatMap((l) => l.pipeline.map((segment) => segment.map((t) => t.text)));
  const sets = tokens.filter((t) => t[0] === "set");
  const pipefail = sets.some((t) => t.includes("pipefail"));
  const stops = sets.some((t) => t.some((x) => /^-[a-z]*e[a-z]*$/.test(x)));
  return links.flatMap(({ pipeline }, i): CommandPart[] => {
    const s = summarizePipeline(pipeline);
    if (s.setup) return [];
    const alone = pipeline.length === 1 || pipefail || pipeline.map((segment) => summarize(segment)).findIndex((x) => x.label === s.label) === pipeline.length - 1;
    const chained = links.slice(i, -1).every((l) => l.next === "&&" || (l.next === ";" && stops));
    return [{ label: s.label, role: s.role, own: s.own ?? null, exitShown: alone && chained }];
  });
}

/** Tóm tắt một lệnh. Nhiều lệnh khác nhau nối nhau thì không biết cái nào hỏng: nhãn `multi`. */
export function summarizeCommand(raw: string, shell: ShellName): CommandSummary {
  const all = splitCommands(raw, shell).map(summarizePipeline);
  const main = all.filter((s) => !s.setup);
  const shown = main.length > 0 ? main : all.filter((s) => s.label !== OTHER);
  const labels = [...new Set(shown.map((s) => s.label))];
  const roles = new Set(main.map((s) => s.role));
  const looking = main.length > 0 && !roles.has("normal") && !roles.has("check");
  const role: CommandRole = roles.has("check") ? "check" : looking ? (roles.has("probe") ? "probe" : "search") : "normal";
  return { label: labels.length === 0 ? OTHER : labels.length === 1 ? (labels[0] ?? OTHER) : MULTI, role, searches: roles.has("search"), builds: main.some((s) => s.label.endsWith(" build") && s.role === "check") };
}
