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
};
const SUB_CHECKS = words("cargo:build cargo:check cargo:clippy cargo:fmt cargo:test go:build go:vet go:test dotnet:build dotnet:test dotnet:format next:build next:lint vite:build");
const SUB_SEARCHES = words("git:diff git:grep git:merge-base git:ls-files");

/** Lệnh chuẩn bị: không phải thứ người ta muốn chạy, chỉ thành nhãn khi không còn gì khác. */
const SETUP = words("cd pushd popd export set unset source . echo printf sleep true : umask trap wait alias shopt mkdir for done fi esac case function local return exit set-location write-output write-host start-sleep }");
const KEYWORDS = words("if then do else elif while until ! { ( & time exec nohup command sudo nice builtin");
const WRAPPERS = words("npx bunx uvx pipx env timeout xargs");

export interface ParsedToken {
  readonly text: string;
  /** Có phần nằm trong nháy: không bao giờ là tên chương trình hay lệnh con biết trước, trừ khi trùng danh sách. */
  readonly quoted: boolean;
}

/** Bỏ thân heredoc: trong đó là dữ liệu, không phải lệnh. */
function withoutHeredocs(command: string): string {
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

/** Tách thành các lệnh nối bằng `&&`, `||`, `;`, xuống dòng; mỗi lệnh chỉ giữ phần đầu của chuỗi pipe. Không tách trong nháy hay `$(…)`. */
export function splitCommands(raw: string, shell: ShellName): readonly (readonly ParsedToken[])[] {
  const s = withoutHeredocs(raw.slice(0, MAX_COMMAND_CHARS));
  const escape = shell === "bash" ? "\\" : "`";
  const commands: ParsedToken[][] = [];
  let current: ParsedToken[] = [];
  let text = "";
  let quoted = false;
  let started = false;
  let piped = false;
  let depth = 0;
  const endToken = (): void => {
    if (started && !piped) current.push({ text, quoted });
    text = "";
    quoted = false;
    started = false;
  };
  const endCommand = (): void => {
    endToken();
    if (current.length > 0) commands.push(current);
    current = [];
    piped = false;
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
      endCommand();
      i++;
    } else if (c === "|") {
      if (s.charAt(i + 1) === "|") {
        endCommand();
        i++;
      } else {
        endToken();
        piped = true;
      }
    } else if (/\s/.test(c)) endToken();
    else if (c === "(" || c === ")" || c === "{") endToken();
    else {
      text += c;
      started = true;
    }
  }
  endCommand();
  return commands;
}

const programOf = (t: ParsedToken): string => (t.text.split(/[\\/]/).at(-1) ?? "").toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, "");

type Summary = CommandSummary & { readonly setup: boolean };
const SKIP: Summary = { label: OTHER, role: "normal", setup: true };

function summarize(tokens: readonly ParsedToken[]): Summary {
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
  if (head === undefined) return wrapper === null ? SKIP : { label: wrapper === "npx" || wrapper === "env" || wrapper === "xargs" ? wrapper : OTHER, role: "normal", setup: false };
  // PowerShell: gán biến, gọi thuộc tính.
  if (head.text.startsWith("$") && !head.quoted) return SKIP;
  const program = programOf(head);
  if (SETUP.has(program)) return { label: KNOWN_PROGRAMS.has(program) ? program : OTHER, role: "normal", setup: true };
  if (!KNOWN_PROGRAMS.has(program)) return { label: wrapper === "npx" ? "npx" : OTHER, role: "normal", setup: false };
  const rest = tokens.slice(i + 1);
  if (PACKAGE_MANAGERS.has(program)) return packageManager(program, rest);
  const sub = rest.find((t) => !t.text.startsWith("-") && !t.quoted)?.text ?? "";
  const known = SUBS[program]?.has(sub) === true;
  const id = `${program}:${sub}`;
  const role: CommandRole = CHECKS.has(program) || (known && SUB_CHECKS.has(id)) ? "check" : SEARCHES.has(program) || (known && SUB_SEARCHES.has(id)) ? "search" : PROBES.has(program) ? "probe" : "normal";
  return { label: known ? `${program} ${sub}` : program, role, setup: false };
}

function packageManager(program: string, args: readonly ParsedToken[]): Summary {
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
  if (t === undefined) return { label: program, role: "normal", setup: false };
  const inner = programOf(t);
  if (KNOWN_PROGRAMS.has(inner) && !PM_SUBS.has(inner)) return { ...summarize(args.slice(i)), setup: false };
  // Script tự đặt tên: chỉ giữ phần trước dấu `:` khi nó là tên quen (`test:unit` là `test`).
  const sub = t.text.split(":")[0] ?? "";
  if (!PM_SUBS.has(sub)) return { label: ran ? `${program} run` : program, role: "normal", setup: false };
  return { label: `${program} ${sub}`, role: PM_CHECKS.has(sub) ? "check" : "normal", setup: false };
}

/** Tóm tắt một lệnh. Nhiều lệnh khác nhau nối nhau thì không biết cái nào hỏng: nhãn `multi`. */
export function summarizeCommand(raw: string, shell: ShellName): CommandSummary {
  const all = splitCommands(raw, shell).map(summarize);
  const main = all.filter((s) => !s.setup);
  const shown = main.length > 0 ? main : all.filter((s) => s.label !== OTHER);
  const labels = [...new Set(shown.map((s) => s.label))];
  const role = main.some((s) => s.role === "check") ? "check" : main.length > 0 && main.every((s) => s.role === main[0]?.role) ? (main[0]?.role ?? "normal") : "normal";
  return { label: labels.length === 0 ? OTHER : labels.length === 1 ? (labels[0] ?? OTHER) : MULTI, role };
}
