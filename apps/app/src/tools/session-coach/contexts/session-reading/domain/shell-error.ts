import type { ShellErrorDetail, ShellErrorKind, ShellName } from "../../../shared/signals/friction-signal.ts";
import { KNOWN_PROGRAMS } from "./shell-command.ts";

/**
 * Phân loại output của một lệnh shell lỗi (201 AC-3). Kết quả chỉ có mã, tên chương trình trong danh sách biết trước, và tên biến môi trường
 * đúng dạng; không giữ chữ nào khác của output. Câu lỗi là theo quan sát và tài liệu, thiếu câu nào thì chỉ làm `unclassified` tăng.
 */
export interface ShellErrorClass {
  readonly kind: ShellErrorKind;
  readonly detail: ShellErrorDetail | null;
  readonly subject: string | null;
  /**
   * Câu không nhắc tới "biến môi trường". `absent`: `TÊN is not set`, `Missing TÊN`, đủ cho lệnh thường và build, chưa đủ trong output của
   * test hay lint. `required`: `TÊN is required`, có thể chỉ là kiểm dữ liệu, chỉ đủ cho lệnh thường.
   */
  readonly weak?: "absent" | "required";
}

/** Tên bị giữ lại vì có thể là bí mật hoặc không có trong danh sách. */
export const WITHHELD = "other";
const HEAD_CHARS = 4_000;
const TAIL_CHARS = 4_000;

/** Tên biến quen không có `_`. */
const PLAIN_ENV = new Set(["PATH", "HOME", "USER", "SHELL", "TEMP", "TMP", "TERM", "LANG", "EDITOR", "HOST", "PORT", "DEBUG", "CI", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PYTHONPATH", "GOPATH", "GOROOT", "DISPLAY"]);

/**
 * Tên biến giữ lại được: có `_` hoặc nằm trong danh sách. `"ab$P4SSW0RD"` với `set -u` làm mảnh mật khẩu thành "tên biến", nên tên trơn
 * hoặc nhiều số thì bỏ.
 */
export function safeEnvName(name: string): string {
  if (PLAIN_ENV.has(name)) return name;
  const digits = name.replace(/\D/g, "").length;
  return /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(name) && name.length <= 48 && digits <= 3 && !/^(AKIA|ASIA)/.test(name) ? name : WITHHELD;
}

const found = (kind: ShellErrorKind, detail: ShellErrorDetail | null = null, subject: string | null = null): ShellErrorClass => ({ kind, detail, subject });

/** Dòng do chính shell in: `/bin/bash: line 1: …`, `sh: 1: …`, `./x.sh: line 3: …`, `(eval):1: …`, `zsh:1: …`. */
const SHELL_LINE = new RegExp(
  [
    // `pnpm -r` thêm tên gói và tên script vào đầu dòng.
    String.raw`^(?:[\w@./-]{1,80} [\w:.-]{1,40}: )?`,
    String.raw`(?:(?:[A-Za-z]:[^\n"']{0,120}[\\/]|[^\s'"]{0,160}[/\\.])?(?:bash|sh|zsh|dash|ksh)(?:\.exe)?:(?: eval:| -c:)?(?: line \d+:| ?\d+:)?|\(eval\):\d+:)`,
    String.raw` (.{1,400})$`,
  ].join(""),
);
const FOREIGN_TO_BASH = new Set(["dir", "cls", "copy", "del", "move", "ren", "set-location", "findstr"]);
const FOREIGN_TO_POWERSHELL = new Set(["export", "source", "unset"]);

function missingCommand(rawName: string, shell: ShellName): ShellErrorClass {
  const name = rawName.trim().replace(/^["'`]|["'`]$/g, "");
  const lower = name.toLowerCase();
  // `$env:X=1` trong bash còn lại `:X=1`; `X=1 lệnh` trong PowerShell thành một "chương trình" tên `X=1`.
  const foreign = shell === "bash" ? /^\$?(?:env)?:/i.test(name) || /^[A-Z][a-z]+-[A-Z][A-Za-z]+$/.test(name) || FOREIGN_TO_BASH.has(lower) : FOREIGN_TO_POWERSHELL.has(lower) || /^[A-Za-z_]\w*=/.test(name);
  if (foreign) return found("shell_syntax", "wrong_dialect");
  const program = (lower.split(/[\\/]/).at(-1) ?? "").replace(/\.(exe|cmd|bat|ps1)$/, "");
  return found("command_not_found", null, KNOWN_PROGRAMS.has(program) ? program : WITHHELD);
}

function fromShellLine(body: string, shell: ShellName): ShellErrorClass | null {
  const missing = /^(.{1,120}?): (?:command )?not found$/.exec(body) ?? /^command not found: (.{1,120})$/.exec(body);
  if (missing !== null) return missingCommand(missing[1] ?? "", shell);
  const unset = /^(\w{1,120}): (?:unbound variable|parameter (?:null or )?not set)/.exec(body);
  if (unset !== null) return found("env_missing", "shell_unset", safeEnvName(unset[1] ?? ""));
  if (/here-document/.test(body)) return found("shell_syntax", "heredoc");
  if (/unexpected EOF while looking for matching|unterminated quoted string|unmatched ["'`]/i.test(body)) return found("shell_syntax", "quoting");
  if (/syntax error|bad substitution|parse error near|event not found/i.test(body)) return found("shell_syntax", "other");
  if (/: Permission denied$/.test(body)) return found("permission_denied");
  if (/: No such file or directory$/.test(body)) return found("path_not_found");
  return null;
}

/** Theo từng dòng và lọc bằng chữ trước: hàm này chạy trên **mọi** kết quả tool, kể cả bảng dài toàn dấu cách. */
function missingOnWindows(text: string): RegExpExecArray | null {
  if (text.includes("is not recognized")) {
    for (const l of text.split(/\r?\n/)) {
      if (!l.includes("is not recognized")) continue;
      const line = l.replace(/^[ \t|]+/, "");
      const m = /^(?:[^'"]{1,120}?: )?The term '([^']{1,120})' is not recognized/.exec(line) ?? /^(?:[\w@./-]{1,80} [\w:.-]{1,40}: )?'([^']{1,120})' is not recognized as an internal or external command/.exec(line);
      if (m !== null) return m;
    }
  }
  // Câu chữ đổi theo ngôn ngữ Windows, dòng này thì không.
  return text.includes("CommandNotFoundException") ? /CategoryInfo\s{0,20}:\s{0,20}ObjectNotFound: \(([^:()\n]{1,120}):String\)[^\n]{0,400}(?:\n[^\n]{0,400})?CommandNotFoundException/.exec(text) : null;
}

/** Lỗi do chính shell báo, không phải chương trình bên trong (201 AC-2). Dùng được cho cả output của lệnh thoát mã 0. */
export function shellOwnError(output: string, shell: ShellName): ShellErrorClass | null {
  const text = clip(output);
  if (/not found|unbound|not set|syntax|here-document|unexpected EOF|unterminated|unmatched|bad substitution|parse error|Permission denied|No such file/i.test(text)) {
    for (const l of text.split(/\r?\n/)) {
      const body = SHELL_LINE.exec(l)?.[1];
      const c = body === undefined ? null : fromShellLine(body.trim(), shell);
      if (c !== null) return c;
    }
  }
  // Script có dòng `#!/usr/bin/env node` mà máy thiếu `node`, hoặc xuống dòng kiểu Windows (`bash\r`).
  const shebang = /^(?:\/usr\/bin\/)?env: ['‘"]?([^'’"\n]{1,60}?)['’"]?: No such file or directory/m.exec(text)?.[1];
  if (shebang !== undefined) return /\r|\\r/.test(shebang) ? found("shell_syntax", "other") : missingCommand(shebang, shell);
  const windows = missingOnWindows(text);
  if (windows !== null) return missingCommand(windows[1] ?? "", shell);
  if (/TerminatorExpectedAtEndOfString|MissingEndCurlyBrace|MissingEndParenthesis|^[ \t|]*(?:The string is missing the terminator|Missing closing )/m.test(text)) return found("shell_syntax", "quoting");
  if (/is not a valid statement separator|InvalidEndOfLine/.test(text)) return found("shell_syntax", "wrong_dialect");
  if (/FullyQualifiedErrorId\s*:\s*(?:UnexpectedToken|ExpectedExpression|ExpectedValueExpression|MissingExpression)|CategoryInfo\s*:\s*ParserError|^ParserError:/m.test(text)) return found("shell_syntax", "other");
  // Câu lỗi PowerShell theo ngôn ngữ Windows; mã lỗi thì không.
  if (/FullyQualifiedErrorId\s*:\s*CommandNotFoundException|\bCommandNotFoundException\b/.test(text)) return found("command_not_found", null, WITHHELD);
  return null;
}

const ENV_WORD = String.raw`\b[Ee]nv(?:ironment)?\s+var(?:iable)?s?\b`;
const ENV_NAME = String.raw`["'\x60$]{0,2}([A-Z][A-Z0-9_]{1,80})\b["'\x60]?`;
const ABSENT = String.raw`(?:(?:is|was|has|does|must|are)\s+)?(?:not\b|missing\b|undefined\b|unset\b|required\b|empty\b|be\s+(?:set|provided|defined)\b)`;
/** Phải vừa nói "biến môi trường" vừa nói "thiếu": Node và nhiều chương trình nhắc tới biến đã đặt. */
const ENV_EXPLICIT: readonly RegExp[] = [
  new RegExp(String.raw`${ENV_WORD}\s+not\s+found\s*:?\s+${ENV_NAME}`),
  new RegExp(String.raw`\b(?:[Mm]issing|[Rr]equired|[Uu]nset|[Uu]ndefined)\b[^\n]{0,40}?${ENV_WORD}\s*:?\s+${ENV_NAME}`),
  new RegExp(String.raw`${ENV_WORD}\s*:?\s+${ENV_NAME}\s+${ABSENT}`),
  new RegExp(String.raw`${ENV_NAME}\s+${ENV_WORD}\s+${ABSENT}`),
];
const ENV_WEAK: readonly RegExp[] = [/\b([A-Z][A-Z0-9]*_[A-Z0-9_]{1,80})["'`]?\s+(?:is|was|must\s+be)\s+(?:not\s+(?:set|configured|provided)|missing|unset|required|set|provided)\b/, /\b[Mm]issing\s+["'`$]{0,2}([A-Z][A-Z0-9]*_[A-Z0-9_]{1,80})\b/];

/** Chương trình báo thiếu biến môi trường. */
function envReported(text: string): ShellErrorClass | null {
  for (const re of ENV_EXPLICIT) {
    const name = re.exec(text)?.[1];
    if (name !== undefined) return found("env_missing", "program_reported", safeEnvName(name));
  }
  const key = /^KeyError: '([A-Z][A-Z0-9_]{1,80})'/m.exec(text)?.[1];
  if (key !== undefined && /\benviron\b/.test(text)) return found("env_missing", "program_reported", safeEnvName(key));
  for (const re of ENV_WEAK) {
    const m = re.exec(text);
    // `X is set` không phải lỗi; `X must be set` thì phải.
    if (m?.[1] !== undefined && !/\s(?:is|was)\s+(?:set|provided)$/.test(m[0])) return { ...found("env_missing", "program_reported", safeEnvName(m[1])), weak: /required$/.test(m[0]) ? "required" : "absent" };
  }
  return null;
}

/** Câu của các loại này cũng hay có trong mã nguồn hay log mà lệnh đang in ra, nên lệnh xem và tìm không được dựa vào chúng. */
export const GENERIC_KINDS: ReadonlySet<ShellErrorKind> = new Set(["git_state", "bad_usage", "http_error", "script_error"]);

/** Thứ tự quyết định: loại có cách sửa rõ đứng trước, loại chung chung (201 AC-14) đứng sau. */
const RULES: ReadonlyArray<readonly [ShellErrorKind, RegExp]> = [
  ["module_not_found", /Cannot find (?:module|package) |ERR_MODULE_NOT_FOUND|ModuleNotFoundError|No module named /],
  ["wrong_directory", /not a git repository|No package\.json|ERR_PNPM_NO_(?:IMPORTER_MANIFEST_FOUND|PKG_MANIFEST)|ENOENT[^\n]{0,200}package\.json|Could not find a package\.json/i],
  ["port_in_use", /EADDRINUSE|address already in use/i],
  // Mã lỗi phải đúng hoa thường và trọn từ: `FileNotFoundError` có chứa "eNotFound".
  ["network", /\b(?:ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|SELF_SIGNED_CERT\w*|UNABLE_TO_VERIFY_LEAF_SIGNATURE)\b|Could not resolve host|[Ff]ailed to connect to |Couldn't connect to server|Cannot connect to the Docker daemon|[Cc]onnection refused|Temporary failure in name resolution|certificate verify failed|SSL certificate problem|CONNECT tunnel failed/],
  ["permission_denied", /[Pp]ermission denied|Operation not permitted|Read-only file system|\bEROFS\b|Access is denied|\bEACCES\b|\bEPERM\b|UnauthorizedAccess/],
  ["path_not_found", /[Nn]o such file or directory|cannot access |Cannot find path|cannot find the (?:path|file)|\bENOENT\b|ItemNotFoundException|PathNotFound/],
  // `error: failed to push some refs` và bạn bè: git từ chối vì trạng thái repo, không phải vì gõ sai.
  ["git_state", /\bnothing to commit\b|^CONFLICT \(|Automatic merge failed|failed to push some refs|would be overwritten by (?:merge|checkout)|pathspec '[^\n]{0,200}' did not match|not something we can merge|\.lock': File exists|You have unstaged changes|has no upstream branch|No configured push destination|No stash entries found/m],
  ["bad_usage", /(?<!EINVAL: )(?<!\] )\b(?:[Uu]nknown|[Uu]nrecogni[sz]ed|[Ii]nvalid|[Ii]llegal|[Uu]nexpected|[Bb]ad) (?:compiler )?(?:option|argument|flag|command|subcommand|switch|shorthand flag)s?\b|\bNo such option\b|: is unknown$|is not a git command|missing (?:destination )?(?:file )?operand|No rule to make target/m],
  ["http_error", /\(HTTP [45]\d\d\)|\bHTTP(?: Error)? [45]\d\d\b|returned error: [45]\d\d\b/],
  ["script_error", /^Traceback \(most recent call last\)|^[ \t]*File "<(?:string|stdin)>", line \d|^\[(?:eval|stdin)\]:\d|^(?:Uncaught )?(?:[A-Z][A-Za-z]*)?(?:Syntax|Type|Reference|Range|Name|Key|Value|Attribute|Index|Indentation|ZeroDivision)Error\b|^\w+: parse error\b|unterminated `s' command/m],
];

export function classifyShellError(output: string, shell: ShellName): ShellErrorClass {
  const text = clip(output);
  // Câu của Claude Code đứng ngay sau dòng mã thoát; thư viện test cũng in câu giống vậy ở giữa output.
  if (/^\s*Command timed out after \d/.test(text)) return found("timeout");
  const own = shellOwnError(text, shell);
  if (own !== null) return own;
  const env = envReported(text);
  if (env !== null) return env;
  for (const [kind, re] of RULES) if (re.test(text)) return found(kind);
  return found("unclassified");
}

/** Chỉ xem đầu và cuối: câu lỗi nằm ở đó, còn output có thể dài hàng MB. */
function clip(output: string): string {
  return output.length <= HEAD_CHARS + TAIL_CHARS ? output : `${output.slice(0, HEAD_CHARS)}\n${output.slice(-TAIL_CHARS)}`;
}

const EXIT_CODE = /^\s*(?:Error:\s*)?Exit code (\d{1,10})\b/;

/** `null`: không phải lệnh chạy rồi thoát với mã lỗi (bị từ chối quyền, bị ngắt). */
export function exitCodeOf(output: string): { readonly code: number; readonly rest: string } | null {
  const m = EXIT_CODE.exec(output.slice(0, 200));
  return m === null ? null : { code: Number(m[1]), rest: output.slice(m[0].length) };
}

/**
 * Lệnh thoát với mã lỗi: đọc output trước; không hiểu output thì mới xét mã thoát mà shell và `timeout` dùng theo quy ước. `own`: chính shell
 * báo lỗi.
 */
export function classifyRun(exit: { readonly code: number | null; readonly rest: string }, shell: ShellName): ClassifiedRun {
  const error = classifyShellError(exit.rest, shell);
  return error.kind === "unclassified" ? classifyExitCode(exit.code) : { error, own: shellOwnError(exit.rest, shell) !== null };
}

export interface ClassifiedRun {
  readonly error: ShellErrorClass;
  readonly own: boolean;
}

/** Khi output không nói gì dùng được. */
export function classifyExitCode(code: number | null): ClassifiedRun {
  if (code === 124) return { error: found("timeout"), own: false };
  if (code === 126) return { error: found("permission_denied"), own: true };
  if (code === 127) return { error: found("command_not_found", null, WITHHELD), own: true };
  return { error: found("unclassified"), own: false };
}

/** Lệnh quá giờ được chuyển sang chạy nền: không có mã thoát. */
export const isBackgrounded = (output: string): boolean => /did not complete within its .{0,40}timeout/.test(output.slice(0, 1_000));
