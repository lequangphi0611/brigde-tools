import type { ShellName } from "../../../shared/signals/friction-signal.ts";
import type { RunOutcome } from "../../../shared/timeline/session-timeline.ts";
import { exitCodeOf, shellOwnError } from "./shell-error.ts";
import { hookResultOf, refusalOf, type HookRunRule } from "./tool-refusal.ts";
import type { WorkCommand } from "./work-command.ts";

const SCAN_CHARS = 4_000;
/** Đầu dòng của câu tổng kết; dấu tích là tên một test đã xanh, không phải tổng kết. */
const HEAD = String.raw`^[^\w✓✔√\n]{0,40}`;
const line = (body: string): RegExp => new RegExp(HEAD + body, "m");

/** Lệnh kiểm chưa chạy: chưa cài gói, không có script, không có test nào. */
const NOT_RUN = [
  /^make(?:\[\d+\])?: \*\*\* No (?:rule to make target|targets specified)/m,
  /\bERR_PNPM_(?!RECURSIVE_)[A-Z_]+/,
  /\b(?:Missing script|Script not found)\b|\bCouldn't find a script named\b/,
  /\bCommand "[^"\n]{1,80}" not found/,
  /\bNo test(?:s| files| suites) found\b|\bno tests ran\b/,
  /\bNo files matching the pattern\b/,
];
/** Chỉ có khi lệnh kiểm hỏng, và do chính nó in ra. */
const OWN_FAILED = [
  line(String.raw`(?:Type )?Errors:?[ \t]+[1-9]\d* errors?\b`),
  /\b\d+ passed\b[^\n]{0,80}\b[1-9]\d* errors?\b/,
  /\bthreshold[^\n]{0,60}not met|does not meet[^\n]{0,60}\bthreshold/i,
  /^ERROR: Coverage failure/m,
  line(String.raw`[1-9]\d* (?:interrupted|did not run)\b`),
  /^[ \t]*[1-9]\d* errors? (?:was|were) not a part of any test/m,
  /^panic: /m,
  /^error: (?:test failed|could not compile|\d+ targets? failed)/m,
];
/** Dòng tổng kết của lint, typecheck: chắc là đỏ, trừ khi nằm cạnh một dòng test xanh trong chuỗi có lệnh khác. */
const LINT_FAILED = [line(String.raw`Found [1-9]\d* errors?\b`), /✖ [1-9]\d* problems? \([1-9]/];
/** Trình chạy script báo hỏng: đúng là có lệnh đỏ, nhưng trong một chuỗi thì không biết lệnh nào. */
const RUNNER_FAILED = [/\bELIFECYCLE\b|^npm (?:ERR!|error)/m, /^error Command failed with exit code [1-9]/m, /^error: script "[^"\n]{1,80}" exited with code [1-9]/m, /^make(?:\[\d+\])?: \*\*\* /m];
/** Thường là đỏ, nhưng cũng có thể là chữ mà một test đang xanh in ra. */
const LIKELY_FAILED = [
  line(String.raw`(?:Tests?|Test Files|Test Suites):?\s[^\n]*\b[1-9]\d* failed`),
  /^=+ [^\n]*\b[1-9]\d* (?:failed|error)/m,
  line(String.raw`[1-9]\d* (?:failed|failing)\b`),
  /\bBUILD (?:FAILED|FAILURE)\b/,
  /\berror TS\d+:/,
  /^[ \t]*(?:--- FAIL|FAIL)\b/m,
  /^test result: FAILED/m,
  /^\S+\.go:\d+(?::\d+)?: /m,
];
/** Dòng tổng kết nói **cả** lần chạy xanh. Go và Cargo in một dòng cho mỗi gói nên không có ở đây; vitest, jest phải có dòng tổng số file. */
const PASSED = [
  /^[^\w\n]*Test Files\s(?![^\n]*failed)[^\n]*\b[1-9]\d* passed/m,
  /^[^\w\n]*Test Suites:\s(?![^\n]*failed)[^\n]*\b[1-9]\d* passed/m,
  /^=+ (?![^\n]*(?:failed|error))[^\n]*\b[1-9]\d* passed\b[^\n]* in [\d.]+/m,
  /^(?![^\n]*(?:failed|error))[1-9]\d* passed\b[^\n]* in [\d.]+/m,
  /^[ \t]*[1-9]\d* passing\b/m,
  /\bBUILD SUCCESS(?:FUL)?\b/,
];

/** Playwright in số đỏ rồi danh sách test đỏ, sau cùng mới tới số xanh: phải thấy đoạn trước đó mới biết là không có số đỏ. */
const PLAYWRIGHT_PASSED = /^[ \t]*[1-9]\d* passed \([\d.]+m?s?\)/m;
const PLAYWRIGHT_RUNNING = /^[ \t]*(?:Running [1-9]\d* tests?\b|[✓✔✘]\s|\[[1-9]\d*\/[1-9]\d*\])/m;
const SEPARATE_FAILED = /^[ \t]*[1-9]\d* failed$/m;

type Said = "passed" | "failed" | "both" | "not_run" | null;
/** 124: `timeout` giết; 126, 127: không chạy được chương trình; trên 128: bị tín hiệu dừng. */
const cutShort = (code: number): boolean => code === 124 || code === 126 || code === 127 || (code > 128 && code < 166);

/** `mixed`: có lệnh khác trong chuỗi, nên câu báo hỏng chung không nói lên lệnh kiểm đỏ. */
function summaryOf(output: string, mixed: boolean): Said {
  const text = (output.length <= 2 * SCAN_CHARS ? output : `${output.slice(0, SCAN_CHARS)}\n${output.slice(-SCAN_CHARS)}`).replace(/\u001b\[[\d;]*m/g, "");
  if (OWN_FAILED.some((re) => re.test(text))) return "failed";
  const [red, green] = [LIKELY_FAILED.some((re) => re.test(text)), PASSED.some((re) => re.test(text)) || (PLAYWRIGHT_PASSED.test(text) && PLAYWRIGHT_RUNNING.test(text) && !SEPARATE_FAILED.test(text))];
  if (LINT_FAILED.some((re) => re.test(text))) return mixed && green ? "both" : "failed";
  if (!red && NOT_RUN.some((re) => re.test(text))) return "not_run";
  // `echo "exit: $?"` ở cuối: khác 0 là đỏ; bằng 0 thì có thể là mã của `tail`.
  const last = Number(/(?:^|\n)[^\n]{0,40}\bexit\w*\W{0,4}(\d{1,3})\W*$/i.exec(text.slice(-200))?.[1] ?? 0);
  if (cutShort(last)) return "not_run";
  if (!mixed && (last !== 0 || RUNNER_FAILED.some((re) => re.test(text)))) return "failed";
  return red && green ? "both" : red ? "failed" : green ? "passed" : null;
}

export interface JudgedRun {
  readonly outcome: RunOutcome;
  readonly byHook: boolean;
  /** Lệnh đã chạy tới hết, dù xanh hay đỏ: chỉ khi đó thời gian của lời gọi mới là thời gian một lần chạy. */
  readonly finished: boolean;
}

/** Kết quả một lời gọi shell (211 AC-3). Không chắc thì `unknown`, không đoán. */
export function judgeRun(result: { readonly isError: boolean; readonly text: string }, shell: ShellName, command: WorkCommand, hookRules: readonly HookRunRule[]): JudgedRun {
  const of = (outcome: RunOutcome, finished = true, byHook = false): JudgedRun => ({ outcome, byHook, finished });
  if (!result.isError) {
    if (command.exitShown) return of(shellOwnError(result.text, shell) === null || command.check ? "passed" : "unknown");
    if (!command.check) return of("unknown");
    const said = summaryOf(result.text, command.mixed);
    return of(said === "failed" ? "failed" : said === "passed" && command.summaryTells ? "passed" : "unknown", said !== "not_run");
  }
  const exit = exitCodeOf(result.text);
  if (exit !== null) {
    if (cutShort(exit.code) || /^\s*Command timed out after \d|\[Request interrupted by user/.test(exit.rest.slice(0, SCAN_CHARS))) return of(command.check || exit.code !== 127 ? "unknown" : "failed", false);
    if (!command.check) return of("failed");
    // Lệnh kiểm chưa chạy, hoặc không chạy hết: không nói lên code đỏ hay xanh.
    const said = summaryOf(exit.rest, command.mixed);
    if (said === "not_run" || (said !== "failed" && shellOwnError(exit.rest, shell) !== null)) return of("unknown", false);
    // Có lệnh khác trong chuỗi, hoặc `pnpm test | grep FAIL` thoát mã 1 vì **không** thấy gì: phải thấy output nói đỏ.
    if ((command.mixed || !command.exitShown) && said !== "failed") return of("unknown", !command.mixed);
    return of("failed");
  }
  const { reason, text } = refusalOf(result.text);
  switch (reason) {
    case "hook": {
      const { outcome } = hookResultOf(text, hookRules);
      const ran = outcome === "passed" || outcome === "failed";
      return of(ran || outcome === "blocked" ? outcome : "unknown", ran, true);
    }
    case "permission":
    case "invalid_input":
      return of("blocked", false);
    case "user_refused":
      return of("refused", false);
    default:
      return of("unknown", false);
  }
}
