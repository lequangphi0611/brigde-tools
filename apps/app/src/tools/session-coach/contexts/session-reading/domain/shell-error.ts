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
const SHELL_LINE = /^(?:.{0,160}?(?:bash|\bsh|zsh|dash|ksh)(?:\.exe)?:(?: eval:)?(?: line \d+:| ?\d+:)?|\(eval\):\d+:) (.{1,400})$/;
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
  const windows = /The term '([^'\n]{1,120})' is not recognized/.exec(text) ?? /'([^'\n]{1,120})' is not recognized as an internal or external command/.exec(text);
  if (windows !== null) return missingCommand(windows[1] ?? "", shell);
  if (/TerminatorExpectedAtEndOfString|MissingEndCurlyBrace|MissingEndParenthesis|The string is missing the terminator/.test(text)) return found("shell_syntax", "quoting");
  if (/is not a valid statement separator|InvalidEndOfLine/.test(text)) return found("shell_syntax", "wrong_dialect");
  if (/FullyQualifiedErrorId\s*:\s*(?:UnexpectedToken|ExpectedExpression|ExpectedValueExpression|MissingExpression)|CategoryInfo\s*:\s*ParserError/.test(text)) return found("shell_syntax", "other");
  // Câu lỗi PowerShell theo ngôn ngữ Windows; mã lỗi thì không.
  if (/FullyQualifiedErrorId\s*:\s*CommandNotFoundException|\bCommandNotFoundException\b/.test(text)) return found("command_not_found", null, WITHHELD);
  return null;
}

const ENV_REPORTED: readonly RegExp[] = [
  /\b[Ee]nv(?:ironment)?\s+var(?:iable)?s?(?:\s+not\s+found)?\s*:?\s+["'`$]{0,2}([A-Z][A-Z0-9_]{1,80})\b/,
  /\b([A-Z][A-Z0-9_]{1,80})["'`]?\s+env(?:ironment)?\s+var(?:iable)?\b/,
  /\b([A-Z][A-Z0-9]*_[A-Z0-9_]{1,80})["'`]?\s+(?:is|was)\s+(?:not\s+(?:set|defined|configured)|missing|undefined|required)\b/,
  /\b(?:[Mm]issing|[Uu]nset)\s+["'`$]{0,2}([A-Z][A-Z0-9]*_[A-Z0-9_]{1,80})\b/,
];

/** Chương trình báo thiếu biến môi trường. Câu phải nói rõ là biến môi trường, hoặc tên có `_` kèm "not set", "missing"… */
function envReported(text: string): ShellErrorClass | null {
  for (const re of ENV_REPORTED) {
    const name = re.exec(text)?.[1];
    if (name !== undefined) return found("env_missing", "program_reported", safeEnvName(name));
  }
  const key = /\bKeyError: '([A-Z][A-Z0-9_]{1,80})'/.exec(text)?.[1];
  return key !== undefined && /\benviron\b/.test(text) ? found("env_missing", "program_reported", safeEnvName(key)) : null;
}

const RULES: ReadonlyArray<readonly [ShellErrorKind, RegExp]> = [
  ["module_not_found", /Cannot find (?:module|package) |ERR_MODULE_NOT_FOUND|ModuleNotFoundError|No module named /],
  ["wrong_directory", /not a git repository|No package\.json|ERR_PNPM_NO_(?:IMPORTER_MANIFEST_FOUND|PKG_MANIFEST)|ENOENT[^\n]{0,200}package\.json|Could not find a package\.json/i],
  ["port_in_use", /EADDRINUSE|address already in use/i],
  ["network", /Could not resolve host|Failed to connect to|Couldn't connect to server|Cannot connect to the Docker daemon|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|Connection refused|Temporary failure in name resolution|certificate verify failed|SSL certificate problem|SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE/i],
  ["permission_denied", /Permission denied|Access is denied|EACCES|\bEPERM\b|UnauthorizedAccess/i],
  ["path_not_found", /No such file or directory|cannot access |Cannot find path|cannot find the (?:path|file)|\bENOENT\b|ItemNotFoundException|PathNotFound/i],
];

export function classifyShellError(output: string, shell: ShellName): ShellErrorClass {
  const text = clip(output);
  if (/^\s*Command timed out after |\bCommand timed out after \d/m.test(text)) return found("timeout");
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

/** Lệnh quá giờ được chuyển sang chạy nền: không có mã thoát. */
export const isBackgrounded = (output: string): boolean => /did not complete within its .{0,40}timeout/.test(output.slice(0, 1_000));
