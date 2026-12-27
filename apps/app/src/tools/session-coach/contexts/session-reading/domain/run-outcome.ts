import type { ShellName } from "../../../shared/signals/friction-signal.ts";
import type { RunOutcome } from "../../../shared/timeline/session-timeline.ts";
import { exitCodeOf, shellOwnError } from "./shell-error.ts";
import { hookResultOf, refusalOf, type HookRunRule } from "./tool-refusal.ts";
import type { WorkCommand } from "./work-command.ts";

const SCAN_CHARS = 4_000;
/** Dòng tổng kết của các chương trình test, lint, build quen; chỉ tin khi mã thoát bị che (`| tail`). */
const FAILED = [
  /^\W*(?:Tests?|Test Files|Test Suites):?\s[^\n]*\b[1-9]\d* failed/m,
  /^=+ [^\n]*\b[1-9]\d* (?:failed|error)/m,
  /^\W*[1-9]\d* (?:failed|failing)\b/m,
  /\bBUILD FAILED\b|\bBUILD FAILURE\b/,
  /\berror TS\d+:/,
  /\bELIFECYCLE\b|^npm ERR!/m,
  /✖ [1-9]\d* problems? \([1-9]/,
  /^make(?:\[\d+\])?: \*\*\* /m,
  /^(?:--- FAIL|FAIL)\b/m,
  /^test result: FAILED/m,
];
const PASSED = [/^\W*(?:Tests?|Test Suites):?\s[^\n]*\b[1-9]\d* passed/m, /^=+ [^\n]*\b[1-9]\d* passed/m, /^\W*[1-9]\d* (?:passed|passing)\b/m, /\bBUILD SUCCESSFUL\b|\bBUILD SUCCESS\b/, /^ok\s+\S+\s+[\d.]+s/m, /^test result: ok/m];

function summaryOf(output: string): "passed" | "failed" | null {
  // eslint-disable-next-line no-control-regex -- mã màu ANSI
  const text = (output.length <= 2 * SCAN_CHARS ? output : `${output.slice(0, SCAN_CHARS)}\n${output.slice(-SCAN_CHARS)}`).replace(/\u001b\[[\d;]*m/g, "");
  return FAILED.some((re) => re.test(text)) ? "failed" : PASSED.some((re) => re.test(text)) ? "passed" : null;
}

export interface JudgedRun {
  readonly outcome: RunOutcome;
  readonly byHook: boolean;
}

/** Kết quả một lời gọi shell (211 AC-3). Không chắc thì `unknown`, không đoán. */
export function judgeRun(result: { readonly isError: boolean; readonly text: string }, shell: ShellName, command: WorkCommand, hookRules: readonly HookRunRule[]): JudgedRun {
  const of = (outcome: RunOutcome, byHook = false): JudgedRun => ({ outcome, byHook });
  if (!result.isError) {
    if (!command.check) return of(shellOwnError(result.text, shell) === null ? "passed" : "unknown");
    // Mã thoát 0 mà output nói đỏ: mã bị che bởi pipe hay lệnh đứng sau.
    const said = summaryOf(result.text);
    if (said === "failed") return of(command.exitShown ? "unknown" : "failed");
    return of(command.exitShown || (said === "passed" && !command.base.includes(" + ")) ? "passed" : "unknown");
  }
  // `pnpm test | grep FAIL` thoát mã 1 khi **không** thấy gì.
  if (exitCodeOf(result.text) !== null) return of(command.check && !command.exitShown && summaryOf(result.text) !== "failed" ? "unknown" : "failed");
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
