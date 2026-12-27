import { codeOf } from "../../../shared/signals/friction-signal.ts";
import type { PullRequestMark, SessionTimeline, TimeTotals, WorkItem, WorkPhase, WorkPhaseName } from "../../../shared/timeline/session-timeline.ts";
import { NO_TIME, activeMs, addTotals, totalsIn } from "./lane-time.ts";
import type { BranchMark } from "./timeline-collector.ts";

/** Nhánh chung: nhiều việc khác nhau cùng ở đó, nên không nói lên session đang làm việc nào. */
const SHARED_BRANCHES: ReadonlySet<string> = new Set(["main", "master", "develop", "development", "dev", "trunk", "staging", "production"]);

interface Part {
  readonly timeline: SessionTimeline;
  /** Epoch ms của `startedAt`. */
  readonly t0: number;
  readonly branch: string | null;
  readonly from: number;
  readonly to: number;
}

/**
 * Chia một session theo nhánh git. Phần ở nhánh chung ngay trước khi sang nhánh mới là lúc nhận task, nên thuộc việc của nhánh mới, tính từ
 * câu đầu tiên user gõ ở đó; phần trước câu ấy là việc cũ chưa dọn xong.
 */
function partsOf(timeline: SessionTimeline, marks: readonly BranchMark[]): readonly Part[] {
  const t0 = Date.parse(timeline.startedAt);
  const end = Date.parse(timeline.endedAt) - t0;
  const runs: Array<{ readonly branch: string | null; from: number; to: number }> = [];
  for (const m of marks) {
    const branch = m.branch === null || SHARED_BRANCHES.has(m.branch.toLowerCase()) ? null : m.branch;
    const p = runs.at(-1);
    if (p?.branch === branch && p !== undefined) continue;
    if (p !== undefined) p.to = m.at - t0;
    runs.push({ branch, from: p === undefined ? 0 : m.at - t0, to: end });
  }
  const own = runs.filter((r) => r.branch !== null);
  if (own.length === 0) return [{ timeline, t0, branch: null, from: 0, to: end }];
  for (const [i, r] of runs.entries()) {
    if (r.branch !== null) continue;
    const [before, after] = [runs[i - 1], runs[i + 1]];
    const asked = before === undefined ? r.from : timeline.prompts.find((p) => p >= r.from && p < r.to);
    const cut = after === undefined || asked === undefined ? r.to : asked;
    if (before !== undefined) before.to = cut;
    if (after !== undefined) after.from = cut;
  }
  return own.map((r) => ({ timeline, t0, branch: r.branch, from: r.from, to: r.to }));
}

interface Draft {
  readonly branch: string | null;
  readonly key: string;
  readonly parts: Part[];
  joinedByPullRequest: boolean;
}

const marksIn = (p: Part): readonly PullRequestMark[] => p.timeline.pullRequests.filter((m) => (m.at === null ? true : m.at >= p.from && m.at <= p.to));

/** Nối các đoạn session thành từng việc: cùng dự án và cùng nhánh, hoặc cùng PR khi không biết nhánh hay khác thư mục. */
export function workItems(timelines: readonly SessionTimeline[], branches: ReadonlyMap<string, readonly BranchMark[]>): readonly WorkItem[] {
  const drafts = new Map<string, Draft>();
  for (const t of timelines) {
    if (t.viaSdk) continue;
    for (const p of partsOf(t, branches.get(t.session) ?? [])) {
      const key = p.branch === null ? `session|${t.session}` : `${t.project}|${p.branch}`;
      const d = drafts.get(key);
      if (d === undefined) drafts.set(key, { branch: p.branch, key, parts: [p], joinedByPullRequest: false });
      else d.parts.push(p);
    }
  }
  const byPullRequest = new Map<string, Draft>();
  for (const d of [...drafts.values()]) {
    for (const code of new Set(d.parts.flatMap((p) => marksIn(p).flatMap((m) => (m.code === null ? [] : [m.code]))))) {
      const other = byPullRequest.get(code);
      // Hai nhánh khác tên mà cùng gắn một PR: một bên chỉ đang xem PR đó, không phải cùng việc.
      if (other === undefined || other === d) byPullRequest.set(code, d);
      else if ((other.branch === null || d.branch === null || other.branch === d.branch) && drafts.has(d.key) && drafts.has(other.key)) {
        const [keep, gone] = other.branch === null && d.branch !== null ? [d, other] : [other, d];
        keep.parts.push(...gone.parts);
        keep.joinedByPullRequest = true;
        drafts.delete(gone.key);
        byPullRequest.set(code, keep);
      }
    }
  }
  return [...drafts.values()].map(itemOf).sort((a, b) => a.id.localeCompare(b.id));
}

function itemOf(d: Draft): WorkItem {
  const parts = [...d.parts].sort((a, b) => a.t0 + a.from - (b.t0 + b.from));
  const first = parts[0] as Part;
  /** Mốc thời gian thật của mọi thứ xảy ra trong các đoạn của việc này. */
  const inside = <T>(of: (t: SessionTimeline) => readonly T[], at: (x: T) => number): readonly number[] =>
    parts.flatMap((p) => of(p.timeline).map(at).filter((x) => x >= p.from && x <= p.to).map((x) => p.t0 + x)).sort((a, b) => a - b);
  const pull = parts.flatMap((p) => marksIn(p).map((m) => ({ evidence: m.evidence, at: m.at === null ? null : p.t0 + m.at })));
  const timed = pull.flatMap((m) => (m.at === null ? [] : [{ ...m, at: m.at }])).sort((a, b) => a.at - b.at);
  const pr = timed.find((m) => m.evidence === "created") ?? timed[0];
  const start = first.t0 + first.from;
  const edit = inside((t) => t.edits, (x) => x)[0];
  const check = edit === undefined ? undefined : inside((t) => t.commands.filter((c) => c.check && c.outcome !== "blocked" && c.outcome !== "refused"), (c) => c.start).find((x) => x >= edit);
  const base = {
    id: codeOf(d.key),
    project: first.timeline.project,
    joinedBy: d.joinedByPullRequest ? ("pull_request" as const) : d.branch === null ? ("session" as const) : ("branch" as const),
    parts: parts.map((p) => ({ session: p.timeline.session, from: p.from, to: p.to })),
    pullRequest: pr?.evidence ?? pull[0]?.evidence ?? null,
  };
  if (pr === undefined && pull.length > 0) return { ...base, phases: [], phasesMissing: "pull_request_time_unknown", toPullRequestMs: null };
  if (edit === undefined) return { ...base, phases: [], phasesMissing: "no_edit", toPullRequestMs: null };

  const until = pr?.at ?? Number.POSITIVE_INFINITY;
  const spans: ReadonlyArray<readonly [WorkPhaseName, number, number]> = [
    ["understand", start, Math.min(edit, until)],
    ["change", edit, Math.min(check ?? until, until)],
    ["check", check ?? until, until],
    ["after_pr", until, Number.POSITIVE_INFINITY],
  ];
  const totals = (from: number, to: number): TimeTotals =>
    parts.reduce<TimeTotals>((sum, p) => addTotals(sum, totalsIn(p.timeline.segments, Math.max(p.from, from - p.t0), Math.min(p.to, to - p.t0))), NO_TIME);
  const phases = spans.flatMap(([phase, from, to]): WorkPhase[] => (from < to ? [{ phase, totals: totals(from, to) }] : []));
  // PR có từ trước khi sửa dòng đầu tiên: đang làm tiếp trên PR cũ, không đo được "từ nhận task tới PR".
  const whole = pr !== undefined && edit < pr.at;
  return { ...base, phases, phasesMissing: null, toPullRequestMs: whole ? phases.reduce((n, p) => n + (p.phase === "after_pr" ? 0 : activeMs(p.totals)), 0) : null };
}
