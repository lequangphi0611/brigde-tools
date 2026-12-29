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
  /** Chữ thô, gồm cả phần trong nháy và `$(…)`. Chỉ để so hai lệnh với nhau ở bộ nhớ, không bao giờ thành nhãn. */
  readonly raw: string;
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
/** `next`: dấu nối tới chuỗi pipe sau; xuống dòng và khối `{ }` tính như `;`. `&` chỉ tách khi được yêu cầu, vì nhãn của 201 không tách. */
interface Link {
  readonly pipeline: Pipeline;
  readonly next: "&&" | "||" | ";" | "&";
}

/** Tách thành các chuỗi pipe nối bằng `&&`, `||`, `;`, xuống dòng, và `{ }` ở PowerShell. Không tách trong nháy hay `$(…)`. */
export function splitCommands(raw: string, shell: ShellName): readonly Pipeline[] {
  return splitChain(raw, shell).map((l) => l.pipeline);
}

function splitChain(raw: string, shell: ShellName, splitBackground = false): readonly Link[] {
  const s = withoutHeredocs(raw.slice(0, MAX_COMMAND_CHARS), shell);
  const escape = shell === "bash" ? "\\" : "`";
  const links: Link[] = [];
  let pipeline: Array<readonly ParsedToken[]> = [];
  let current: ParsedToken[] = [];
  let text = "";
  let whole = "";
  let quoted = false;
  let started = false;
  let depth = 0;
  const endToken = (): void => {
    if (started) current.push({ text, quoted, raw: whole });
    text = "";
    whole = "";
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
        whole += next;
        started = true;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      for (i++; i < s.length && s.charAt(i) !== c; i++) {
        if (s.charAt(i) === escape && c === '"') {
          i++;
          // Trong nháy kép, bash chỉ bỏ dấu `\` trước vài ký tự: `"c:\work"` giữ nguyên.
          if (!/["$`\\\n]/.test(s.charAt(i))) whole += escape;
        }
        whole += s.charAt(i);
      }
      quoted = true;
      started = true;
      continue;
    }
    if (c === "$" && s.charAt(i + 1) === "(") {
      depth++;
      i++;
      text += "$";
      whole += "$(";
      started = true;
      continue;
    }
    if (depth > 0) {
      whole += c;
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
    } else if (splitBackground && shell === "bash" && c === "&" && !text.endsWith(">") && s.charAt(i + 1) !== ">") {
      endCommand("&");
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
      whole += c;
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
    return task === undefined ? null : plain(`${program} ${task}`, "check", { program, args: rest });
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

/** Một lệnh trong chuỗi (211), đã bỏ các lệnh chuẩn bị. */
export interface CommandPart {
  readonly label: string;
  readonly role: CommandRole;
  readonly own: ProgramCall | null;
  /** Mã thoát 0 của cả chuỗi có chứng minh phần này xong tốt không; `pnpm test | tail`, `pnpm test; echo xong` thì không. */
  readonly exitShown: boolean;
  /** Chạy tách bằng `&`: lời gọi trả về trước khi nó xong. */
  readonly detached: boolean;
  /** Đứng sau `||`: chỉ chạy khi lệnh trước hỏng, không biết có chạy hay không. */
  readonly afterOr: boolean;
  /** Output đi qua lệnh lọc dòng hay chỉ lấy phần đầu: dòng tổng kết còn lại không nói đủ. */
  readonly filtered: boolean;
  /** Thư mục mà các lệnh `cd` đứng trước dẫn tới, chữ thô; `null` khi không có. */
  readonly directory: string | null;
  /** Mọi chữ của đoạn lệnh này, chữ thô. */
  readonly raws: readonly string[];
}

export interface CommandChain {
  readonly parts: readonly CommandPart[];
  /** Có ghi ra file, hay có lệnh sửa file, ở bất kỳ đâu trong chuỗi. */
  readonly writes: boolean;
  /** Vòng chờ: có `sleep` và không có lệnh nào khác ngoài xem, tìm. */
  readonly polls: boolean;
  /** `wait`: chờ các lệnh chạy tách. */
  readonly waits: boolean;
}

const LINE_FILTERS = words("grep egrep fgrep rg ag ack select-string findstr head awk sed jq");
const WRITERS = words("tee out-file set-content add-content dd patch");
const SAFE_TARGET = /^(?:&\d|\/dev\/|\/tmp\/|\$null)/;

function writesFile(tokens: readonly ParsedToken[]): boolean {
  if (tokens.some((t) => WRITERS.has(programOf(t)))) return true;
  const program = tokens.map(programOf).find((p) => p === "sed" || p === "perl" || p === "find");
  if (program !== undefined && tokens.some((t) => (program === "find" ? t.text === "-delete" || t.text.startsWith("-exec") : /^-[a-z]*i/.test(t.text)))) return true;
  return tokens.some((t, i) => {
    const m = t.quoted && t.text === "" ? null : /^1?>{1,2}(.*)$/.exec(t.text);
    return m !== null && !SAFE_TARGET.test(m[1] === "" ? (tokens[i + 1]?.text ?? "") : (m[1] as string));
  });
}

/** `cd a && cd b` là `a/b`; đường dẫn tuyệt đối, `~`, biến và `-` thì bắt đầu lại. */
const joined = (before: string | null, to: string): string => (before === null || /^(?:[\\/~$%-]|[A-Za-z]:)/.test(to) ? to : `${before}/${to}`);

/** Tóm tắt phần còn lại của một lệnh chạy hộ mà 201 chưa nhận ra (`docker compose run --rm app pytest`). */
export function innerCommand(tokens: readonly ParsedToken[]): Pick<CommandPart, "label" | "role" | "own"> {
  const s = summarize(tokens);
  return { label: s.label, role: s.role, own: s.own ?? null };
}

export function commandChain(raw: string, shell: ShellName): CommandChain {
  const links = splitChain(raw, shell, true);
  const programs = links.map((l) => l.pipeline.map((segment) => segment.map((t) => t.text)));
  const sets = programs.flat().filter((t) => t[0] === "set");
  const pipefail = sets.some((t) => t.includes("pipefail"));
  const stops = sets.some((t) => t.some((x) => /^-[a-z]*e[a-z]*$/.test(x)));
  let directory: string | null = null;
  const parts = links.flatMap(({ pipeline, next }, i): CommandPart[] => {
    const first = pipeline[0] ?? [];
    const program = first[0] === undefined ? "" : programOf(first[0]);
    if (program === "cd" || program === "pushd" || program === "set-location") directory = joined(directory, first.find((t, k) => k > 0 && (t.raw === "-" || !t.raw.startsWith("-")))?.raw ?? "~");
    // Không theo được ngăn xếp thư mục: `$…` là "không biết ở đâu".
    if (program === "popd") directory = "$popd";
    const s = summarizePipeline(pipeline);
    if (s.setup) return [];
    const at = Math.max(0, pipeline.findIndex((segment) => summarize(segment).label === s.label));
    const alone = at === pipeline.length - 1 || pipefail;
    // `a && b`: a đỏ thì cả chuỗi đỏ. `a; b` thì mã thoát là của b. PowerShell không có luật này.
    const chained = links.slice(i, -1).every((l) => l.next === "&&" || (l.next === ";" && stops)) && (shell === "bash" || links.length === 1);
    const afterOr = links[i - 1]?.next === "||";
    return [
      {
        label: s.label,
        role: s.role,
        own: s.own ?? null,
        exitShown: alone && chained && next !== "&" && !afterOr && first[0]?.text !== "!",
        detached: next === "&",
        afterOr,
        filtered: pipeline.slice(at + 1).some((segment) => segment[0] !== undefined && LINE_FILTERS.has(programOf(segment[0]))),
        directory,
        raws: (pipeline[at] ?? []).map((t) => t.raw),
      },
    ];
  });
  const has = (name: string): boolean => programs.some((p) => p.some((segment) => segment.includes(name)));
  return {
    parts,
    writes: links.some((l) => l.pipeline.some(writesFile)),
    polls: (has("sleep") || has("start-sleep")) && parts.every((p) => p.role === "search" || p.role === "probe"),
    waits: programs.some((p) => p[0]?.[0] === "wait"),
  };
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
