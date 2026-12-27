import type { AgentBaseline, CommandBaseline, ReviewCandidate, ReviewReason, SessionTimeline, Spread, TimeKind, TimeSegment, WorkBaseline, WorkItem, WorkPhaseName } from "../../../shared/timeline/session-timeline.ts";
import { activeMs, totalsIn } from "./lane-time.ts";

const MINUTE = 60_000;
/** Session không có dòng mới trong một giờ thì coi là đã xong. */
export const ENDED_AFTER_MS = 60 * MINUTE;
const MIN_ACTIVE_MS = 5 * MINUTE;
const ENOUGH_SESSIONS = 5;
/** Ít session hơn thì "mức thường gặp" của một lệnh chưa có nghĩa. */
const ENOUGH_FOR_USUAL = 3;
const MAX_ROWS = 200;

const WAIT_MS = 5 * MINUTE;
const WAIT_SHARE = 0.15;
const AGENT_WAIT_MS = 10 * MINUTE;
const AGENT_SHARE = 0.3;
const MANY_REDS = 3;
const SLOW_FACTOR = 1.5;
const MOSTLY_UNKNOWN = 1 / 3;

export function spreadOf(values: readonly number[]): Spread | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const at = (p: number): number => v[Math.max(0, Math.ceil(p * v.length) - 1)] as number;
  return { n: v.length, median: at(0.5), high: at(0.9) };
}

/** Session đem so được: đã kết thúc, do người mở, và đủ dài để có quy trình mà nói. */
export const comparable = (t: SessionTimeline, now: number): boolean => !t.viaSdk && now - Date.parse(t.endedAt) >= ENDED_AFTER_MS && activeMs(t.totals) >= MIN_ACTIVE_MS;

/** Session chính chờ từng lệnh bao lâu. */
function waits(t: SessionTimeline): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const s of t.segments) if (s.kind === "command" && s.label !== null) out.set(s.label, (out.get(s.label) ?? 0) + s.ms);
  return out;
}

function group<T>(items: readonly T[], key: (t: T) => string): readonly T[][] {
  const out = new Map<string, T[]>();
  for (const i of items) {
    const g = out.get(key(i));
    if (g === undefined) out.set(key(i), [i]);
    else g.push(i);
  }
  return [...out.values()];
}

export function baselineOf(all: readonly SessionTimeline[], items: readonly WorkItem[], now: number): WorkBaseline {
  const timelines = all.filter((t) => comparable(t, now));
  const known = new Set(timelines.map((t) => t.session));
  const shareOf = (kind: Exclude<TimeKind, "idle">): Spread | null => spreadOf(timelines.map((t) => t.totals[kind] / activeMs(t.totals)));
  const numbers = (values: ReadonlyArray<number | null>): readonly number[] => values.filter((x) => x !== null);
  const waited = new Map(timelines.map((t) => [t.session, waits(t)]));
  const commands = group(
    timelines.flatMap((t) => t.commands.map((c) => ({ c, t }))),
    (x) => `${x.t.project}|${x.c.label}`,
  )
    .map((rows): CommandBaseline & { readonly total: number } => {
      const { c, t } = rows[0] as (typeof rows)[number];
      const sessions = [...new Set(rows.map((r) => r.t.session))];
      const wait = sessions.map((s) => waited.get(s)?.get(c.label) ?? 0);
      return {
        project: t.project,
        label: c.label,
        runs: rows.length,
        sessions: sessions.length,
        failed: rows.filter((r) => r.c.outcome === "failed").length,
        unclear: rows.filter((r) => r.c.outcome === "unknown").length,
        runMs: spreadOf(numbers(rows.map((r) => r.c.ms))),
        waitMs: spreadOf(wait),
        total: wait.reduce((a, b) => a + b, 0),
      };
    })
    .sort((a, b) => b.total - a.total || b.runs - a.runs || a.label.localeCompare(b.label))
    .slice(0, MAX_ROWS)
    .map(({ total: _, ...row }) => row);
  const agents = group(
    timelines.flatMap((t) => t.agents.map((a) => ({ a, t }))),
    (x) => x.a.label,
  )
    .map((rows): AgentBaseline => ({ label: (rows[0] as (typeof rows)[number]).a.label, runs: rows.length, sessions: new Set(rows.map((r) => r.t.session)).size, runMs: spreadOf(numbers(rows.map((r) => r.a.ms))) }))
    .sort((a, b) => b.runs - a.runs || a.label.localeCompare(b.label))
    .slice(0, MAX_ROWS);
  // Việc chỉ gồm session quá ngắn hay đang chạy thì không đem so.
  const finished = items.filter((i) => i.toPullRequestMs !== null && i.parts.some((p) => known.has(p.session)));
  const phaseOf = (phase: WorkPhaseName): Spread | null => spreadOf(finished.flatMap((i) => i.phases.filter((p) => p.phase === phase).map((p) => activeMs(p.totals))));
  return {
    sessions: timelines.length,
    enough: timelines.length >= ENOUGH_SESSIONS,
    activeMs: spreadOf(timelines.map((t) => activeMs(t.totals))),
    shares: { claude: shareOf("claude"), command: shareOf("command"), agent: shareOf("agent"), tool: shareOf("tool"), user: shareOf("user"), unknown: shareOf("unknown") },
    commands,
    agents,
    toPullRequestMs: spreadOf(numbers(finished.map((i) => i.toPullRequestMs))),
    phases: { understand: phaseOf("understand"), change: phaseOf("change"), check: phaseOf("check"), after_pr: phaseOf("after_pr") },
  };
}

/** Thời gian làm việc nằm trong ít nhất một khoảng. */
function covered(segments: readonly TimeSegment[], spans: ReadonlyArray<readonly [number, number]>): number {
  let [ms, upTo] = [0, Number.NEGATIVE_INFINITY];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (to <= upTo) continue;
    ms += activeMs(totalsIn(segments, Math.max(from, upTo), to));
    upTo = to;
  }
  return ms;
}

/**
 * Session đáng cho AI soi, nhiều thời gian đọng nhất đứng trước (211 AC-8). Xếp theo thời gian đọng chứ không theo độ lệch: chỗ nghẽn có ở
 * **mọi** session thì không lệch khỏi mức thường gặp, mà lại đáng sửa nhất.
 */
export function reviewCandidates(all: readonly SessionTimeline[], items: readonly WorkItem[], baseline: WorkBaseline, now: number): readonly ReviewCandidate[] {
  const usualWait = new Map(baseline.commands.map((c) => [`${c.project}|${c.label}`, c.waitMs]));
  const usual = (s: Spread | null | undefined): number | null => (s !== null && s !== undefined && s.n >= ENOUGH_FOR_USUAL ? s.median : null);
  const pr = baseline.toPullRequestMs;
  const slow = new Map<string, ReviewReason>();
  for (const i of items) {
    if (pr === null || pr.n < ENOUGH_SESSIONS || i.toPullRequestMs === null || i.toPullRequestMs < pr.high || i.toPullRequestMs < SLOW_FACTOR * pr.median) continue;
    // Việc trải nhiều session: chỉ vào session chiếm phần lớn nhất.
    const longest = [...i.parts].sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (longest !== undefined) slow.set(longest.session, { code: "slow_to_pull_request", label: null, ms: i.toPullRequestMs, count: null, usualMs: pr.median });
  }
  const out: ReviewCandidate[] = [];
  for (const t of all) {
    if (!comparable(t, now)) continue;
    const active = activeMs(t.totals);
    /** Phần chưa rõ không được làm một lệnh chờ lâu trông nhỏ đi. */
    const clear = active - t.totals.unknown;
    const reasons: ReviewReason[] = [];
    const spans: Array<readonly [number, number]> = [];
    const spansOf = (match: (s: TimeSegment) => boolean): void => void spans.push(...t.segments.filter(match).map((s) => [s.start, s.start + s.ms] as const));
    for (const [label, ms] of [...waits(t)].sort((a, b) => b[1] - a[1])) {
      if (ms < WAIT_MS || ms < WAIT_SHARE * clear) continue;
      reasons.push({ code: "command_wait", label, ms, count: t.commands.filter((c) => c.label === label && !c.inAgent).length, usualMs: usual(usualWait.get(`${t.project}|${label}`)) });
      spansOf((s) => s.kind === "command" && s.label === label);
    }
    if (t.totals.agent >= AGENT_WAIT_MS && t.totals.agent >= AGENT_SHARE * clear) {
      reasons.push({ code: "agent_wait", label: null, ms: t.totals.agent, count: t.agents.length, usualMs: null });
      spansOf((s) => s.kind === "agent");
    }
    for (const l of t.loops) {
      if (l.reds < MANY_REDS) continue;
      reasons.push({ code: "red_loop", label: l.label, ms: l.ms, count: l.reds, usualMs: null });
      spans.push([l.start, l.end]);
    }
    const late = slow.get(t.session);
    if (late !== undefined) reasons.push(late);
    if (reasons.length === 0) continue;
    const excess = late === undefined ? 0 : Math.min(active, late.ms - (late.usualMs ?? 0));
    out.push({ session: t.session, reasons, ms: Math.max(covered(t.segments, spans), excess), mostlyUnknown: t.totals.unknown > MOSTLY_UNKNOWN * active });
  }
  return out.sort((a, b) => Number(a.mostlyUnknown) - Number(b.mostlyUnknown) || b.ms - a.ms || a.session.localeCompare(b.session));
}
