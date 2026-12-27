import type { ShellName } from "../../../shared/signals/friction-signal.ts";
import type { RunOutcome } from "../../../shared/timeline/session-timeline.ts";
import { exitCodeOf, shellOwnError } from "./shell-error.ts";
import { hookResultOf, refusalOf, type HookRunRule } from "./tool-refusal.ts";
import type { WorkCommand } from "./work-command.ts";

const SCAN_CHARS = 4_000;
/** Đầu dòng của câu tổng kết; dấu tích là tên một test đã xanh, không phải tổng kết. */
const HEAD = String.raw`^[^\w✓✔√\n]{0,40}`;
const line = (body: string): RegExp => new RegExp(HEAD + body, "m");

/** Chỉ có khi cả lần chạy hỏng. */
const SURELY_FAILED = [
  line(String.raw`Errors:?\s+[1-9]\d* errors?\b`),
  /\b\d+ passed\b[^\n]{0,80}\b[1-9]\d* errors?\b/,
  /\bthreshold[^\n]{0,60}not met|does not meet[^\n]{0,60}\bthreshold/i,
  line(String.raw`[1-9]\d* (?:interrupted|did not run)\b`),
  /^\s*[1-9]\d* errors? (?:was|were) not a part of any test/m,
  /^panic: /m,
  /^error: (?:test failed|could not compile|\d+ targets? failed)/m,
  /\bELIFECYCLE\b|^npm ERR!/m,
  /^make(?:\[\d+\])?: \*\*\* /m,
  line(String.raw`Found [1-9]\d* errors?\b`),
  /✖ [1-9]\d* problems? \([1-9]/,
];
/** Thường là đỏ, nhưng cũng có thể là chữ mà một test đang xanh in ra. */
const LIKELY_FAILED = [
  line(String.raw`(?:Tests?|Test Files|Test Suites):?\s[^\n]*\b[1-9]\d* failed`),
  /^=+ [^\n]*\b[1-9]\d* (?:failed|error)/m,
  line(String.raw`[1-9]\d* (?:failed|failing)\b`),
  /\bBUILD (?:FAILED|FAILURE)\b/,
  /\berror TS\d+:/,
  /^\s*(?:--- FAIL|FAIL)\b/m,
  /^test result: FAILED/m,
  /^\S+\.go:\d+(?::\d+)?: /m,
];
/** Dòng tổng kết nói **cả** lần chạy xanh. Go và Cargo in một dòng cho mỗi gói nên không có ở đây; vitest, jest phải có dòng tổng số file. */
const PASSED = [
  /^[^\w\n]*Test Files\s(?![^\n]*failed)[^\n]*\b[1-9]\d* passed/m,
  /^[^\w\n]*Test Suites:\s(?![^\n]*failed)[^\n]*\b[1-9]\d* passed/m,
  /^=+ (?![^\n]*(?:failed|error))[^\n]*\b[1-9]\d* passed\b[^\n]* in [\d.]+/m,
  /^(?![^\n]*(?:failed|error))[1-9]\d* passed\b[^\n]* in [\d.]+/m,
  /^\s*[1-9]\d* passing\b/m,
  /\bBUILD SUCCESS(?:FUL)?\b/,
];

/** Playwright in số đỏ rồi danh sách test đỏ, sau cùng mới tới số xanh: phải thấy đoạn trước đó mới biết là không có số đỏ. */
const PLAYWRIGHT_PASSED = /^\s*[1-9]\d* passed \([\d.]+m?s?\)/m;
const PLAYWRIGHT_RUNNING = /^\s*(?:Running [1-9]\d* tests?\b|[✓✔✘]\s|\[[1-9]\d*\/[1-9]\d*\])/m;
const SEPARATE_FAILED = /^\s*[1-9]\d* failed$/m;

type Said = "passed" | "failed" | "both" | null;
function summaryOf(output: string): Said {
  const text = (output.length <= 2 * SCAN_CHARS ? output : `${output.slice(0, SCAN_CHARS)}\n${output.slice(-SCAN_CHARS)}`).replace(/\u001b\[[\d;]*m/g, "");
  if (SURELY_FAILED.some((re) => re.test(text))) return "failed";
  // `echo "exit: $?"` ở cuối: khác 0 là đỏ; bằng 0 thì có thể là mã của `tail`.
  const last = /(?:^|\n)[^\n]{0,40}\bexit\w*\W{0,4}(\d{1,3})\W*$/i.exec(text.slice(-200))?.[1];
  if (last !== undefined && Number(last) !== 0) return "failed";
  const [red, green] = [LIKELY_FAILED.some((re) => re.test(text)), PASSED.some((re) => re.test(text)) || (PLAYWRIGHT_PASSED.test(text) && PLAYWRIGHT_RUNNING.test(text) && !SEPARATE_FAILED.test(text))];
  return red && green ? "both" : red ? "failed" : green ? "passed" : null;
}

export interface JudgedRun {
  readonly outcome: RunOutcome;
  readonly byHook: boolean;
}

/** Kết quả một lời gọi shell (211 AC-3). Không chắc thì `unknown`, không đoán. */
export function judgeRun(result: { readonly isError: boolean; readonly text: string }, shell: ShellName, command: WorkCommand, hookRules: readonly HookRunRule[]): JudgedRun {
  const of = (outcome: RunOutcome, byHook = false): JudgedRun => ({ outcome, byHook });
  if (!result.isError) {
    if (command.exitShown) return of(shellOwnError(result.text, shell) === null || command.check ? "passed" : "unknown");
    if (!command.check) return of("unknown");
    const said = summaryOf(result.text);
    return of(said === "failed" ? "failed" : said === "passed" && command.summaryTells ? "passed" : "unknown");
  }
  const exit = exitCodeOf(result.text);
  if (exit !== null) {
    if (!command.check) return of("failed");
    // Lệnh kiểm chưa chạy, hoặc không chạy hết: không nói lên code đỏ hay xanh.
    if (exit.code === 126 || exit.code === 127 || /^\s*Command timed out after \d|\[Request interrupted by user/.test(exit.rest.slice(0, SCAN_CHARS)) || shellOwnError(exit.rest, shell) !== null) return of("unknown");
    // Có lệnh khác trong chuỗi, hoặc `pnpm test | grep FAIL` thoát mã 1 vì **không** thấy gì: phải thấy output nói đỏ.
    if (command.mixed || !command.exitShown) return of(summaryOf(exit.rest) === "failed" ? "failed" : "unknown");
    return of("failed");
  }
  const { reason, text } = refusalOf(result.text);
  switch (reason) {
    case "hook": {
      const { outcome } = hookResultOf(text, hookRules);
      return of(outcome === "passed" || outcome === "failed" || outcome === "blocked" ? outcome : "unknown", true);
    }
    case "permission":
    case "invalid_input":
      return of("blocked");
    case "user_refused":
      return of("refused");
    default:
      return of("unknown");
  }
}
