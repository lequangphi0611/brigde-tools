import type { ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import type { FrictionPattern, RefusedCallPattern, ShellErrorPattern } from "../../shared/signals/friction-signal.ts";
import { DEFAULT_DAYS } from "./session-scan-input.ts";
import { line } from "./session-scan-line.ts";

/** Ngưỡng tạm của vision mục 3 (G1): từ 3 mẫu, mỗi mẫu ở từ 3 session, trong 30 ngày. */
export const MIN_SESSIONS = 3;
export const MIN_CANDIDATES = 3;

const pairs = (o: Readonly<Record<string, number>>): string => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(" ");

/** Tính là một mẫu: đủ cụ thể, và không phải prompt do script gửi. */
export const isCountable = (p: FrictionPattern): boolean => (p.kind === "repeated_prompt" ? !p.viaSdk : p.countable);
export const isRepeated = (p: FrictionPattern): boolean => isCountable(p) && p.sessions >= MIN_SESSIONS;
/** Tính vào G1. Lệnh bị từ chối chỉ được đếm: đề xuất về quyền và hook là giai đoạn sau. */
export const isCandidate = (p: FrictionPattern): boolean => p.kind !== "refused_call" && isRepeated(p);

function histogram(patterns: readonly FrictionPattern[]): string {
  const between = (min: number, max: number): number => patterns.filter((p) => p.sessions >= min && p.sessions <= max).length;
  return pairs({ sessions2: between(2, 2), sessions3to5: between(3, 5), sessions6to10: between(6, 10), over10: between(11, Number.POSITIVE_INFINITY) });
}

/** Dòng số đếm tín hiệu (201 AC-9): chỉ mã và số; không lệnh, tên biến, prompt hay mã dự án. */
export function signalLines(label: string, x: ExtractedSource, days: number): string[] {
  const { patterns, shellCommands, rulesVersion } = x.report;
  const shell = patterns.filter((p): p is ShellErrorPattern => p.kind === "shell_error");
  const kinds = [...new Set(shell.map((p) => p.error))].map((kind) => {
    const of = shell.filter((p) => p.error === kind);
    const signals = of.flatMap((p) => p.signals);
    return { kind, errors: signals.length, sessions: new Set(signals.map((s) => s.session)).size, patterns: of.filter(isCountable).length, candidates: of.filter(isCandidate).length };
  });
  const refused = patterns.filter((p): p is RefusedCallPattern => p.kind === "refused_call");
  const refusedBy = [...new Set(refused.map((p) => p.by))].sort().map((by) => {
    const of = refused.filter((p) => p.by === by);
    const signals = of.flatMap((p) => p.signals);
    return { by, calls: signals.length, sessions: new Set(signals.map((s) => s.session)).size, patterns: of.filter(isCountable).length, repeated: of.filter(isRepeated).length };
  });
  const none = x.counts.noExitCode;
  const candidates = patterns.filter(isCandidate);
  const shellCandidates = candidates.filter((p) => p.kind === "shell_error").length;
  // Đọc thiếu, hoặc khoảng ngày khác 30, thì ít mẫu không có nghĩa là không đạt.
  const comparable = x.source.status === "ok" && days === DEFAULT_DAYS;
  const { typed, viaSdk, ...prompts } = x.counts.prompts;
  return [
    line("SIGNALS", label, `rules=${rulesVersion}`, `shellCommands=${shellCommands.reduce((n, c) => n + c.count, 0)}`, pairs({ ...x.counts.shell })),
    line("NO_EXIT_CODE", label, pairs({ hook: none.hook, permission: none.permission, invalidInput: none.invalid_input, userRefused: none.user_refused, cancelled: none.cancelled, other: none.other })),
    line("HOOKS", label, pairs({ ...x.counts.hooks })),
    ...refusedBy.map(({ by, ...n }) => line("REFUSED", label, `by=${by}`, pairs(n))),
    ...(x.counts.shell.unclassified > 0 ? [line("UNCLASSIFIED", label, pairs({ ...x.counts.unclassified }))] : []),
    ...(x.counts.expectedKinds.length > 0 ? [line("EXPECTED", label, pairs(Object.fromEntries(x.counts.expectedKinds.map((c) => [c.code, c.count]))))] : []),
    ...kinds.sort((a, b) => b.errors - a.errors || a.kind.localeCompare(b.kind)).map(({ kind, ...n }) => line("ERROR_KIND", label, `kind=${kind}`, pairs(n))),
    line("PROMPT_GROUPS", label, pairs({ typed, viaSdk, ...prompts })),
    line("REPEATED", label, "kind=shell", histogram(shell.filter(isCountable))),
    line("REPEATED", label, "kind=prompt", histogram(patterns.filter((p) => p.kind === "repeated_prompt" && !p.viaSdk))),
    line("REPEATED", label, "kind=prompt_sdk", histogram(patterns.filter((p) => p.kind === "repeated_prompt" && p.viaSdk))),
    line("G1", label, pairs({ candidates: candidates.length, shell: shellCandidates, prompt: candidates.length - shellCandidates }), `enough=${comparable ? (candidates.length >= MIN_CANDIDATES ? "yes" : "no") : "unknown"}`),
  ];
}
