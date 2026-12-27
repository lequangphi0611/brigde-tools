import { codeOf } from "../../../shared/signals/friction-signal.ts";
import type { PullRequestMark, SessionTimeline, TimeTotals, WorkItem, WorkPhase, WorkPhaseName } from "../../../shared/timeline/session-timeline.ts";
import { NO_TIME, activeMs, addTotals, totalsIn } from "./lane-time.ts";
import { taskBranch } from "./task-branch.ts";
import type { BranchMark } from "./timeline-collector.ts";

/** Quá tỉ lệ này là chưa rõ thì con số không nói lên gì. */
export const MOSTLY_UNKNOWN = 1 / 3;

interface Part {
  readonly timeline: SessionTimeline;
  /** Epoch ms của `startedAt`. */
  readonly t0: number;
  readonly branch: string | null;
  /** `[from, to)`; đoạn cuối của session gồm cả `to`. */
  readonly from: number;
  readonly to: number;
  readonly last: boolean;
  /** Session chỉ có một đoạn: dòng gắn PR không có giờ thì chắc chắn thuộc đoạn này. */
  readonly alone: boolean;
}

/**
 * Chia một session theo nhánh git. Phần ở nhánh chung ngay trước khi sang nhánh mới là lúc nhận task, nên thuộc việc của nhánh mới: tính từ câu
 * đầu tiên user gõ ở đó, hoặc từ câu cuối gõ trước đó nếu việc cũ đã có PR. Quay về nhánh chung rồi user gõ tiếp mà không sang nhánh nào thì
 * phần sau câu ấy không thuộc việc nào biết được.
 */
function partsOf(timeline: SessionTimeline, marks: readonly BranchMark[]): readonly Part[] {
  const t0 = Date.parse(timeline.startedAt);
  const end = Date.parse(timeline.endedAt) - t0;
  const runs: Array<{ readonly branch: string | null; from: number; to: number }> = [];
  for (const m of marks) {
    const branch = taskBranch(m.branch);
    const p = runs.at(-1);
    if (p !== undefined && p.branch === branch) continue;
    if (p !== undefined) p.to = m.at - t0;
    runs.push({ branch, from: p === undefined ? 0 : m.at - t0, to: end });
  }
  const own = runs.filter((r) => r.branch !== null);
  if (own.length === 0) return [{ timeline, t0, branch: null, from: 0, to: end, last: true, alone: true }];
  for (const [i, r] of runs.entries()) {
    if (r.branch !== null) continue;
    const [before, after] = [runs[i - 1], runs[i + 1]];
    const asked = timeline.prompts.find((p) => p >= r.from && p < r.to);
    if (before === undefined) {
      if (after !== undefined) after.from = r.from;
      continue;
    }
    if (after === undefined) {
      before.to = asked ?? r.to;
      continue;
    }
    let cut = asked ?? r.to;
    if (asked === undefined && after.branch !== before.branch) {
      const shipped = timeline.pullRequests.find((p) => p.at !== null && p.at >= before.from && p.at < r.from)?.at;
      const next = shipped === undefined || shipped === null ? undefined : timeline.prompts.filter((p) => p > shipped && p < r.from).at(-1);
      cut = next ?? r.from;
    }
    before.to = cut;
    after.from = cut;
  }
  return own.map((r) => ({ timeline, t0, branch: r.branch, from: r.from, to: r.to, last: r.to === end, alone: own.length === 1 }));
}

const inPart = (p: Part, at: number): boolean => at >= p.from && (at < p.to || (p.last && at === p.to));
/** Tính theo lúc **gọi** lệnh tạo: `gh pr create && git checkout -b việc-kế` xong thì đã ở nhánh khác. */
const marksIn = (p: Part): readonly PullRequestMark[] => p.timeline.pullRequests.filter((m) => (m.from === null ? p.alone : inPart(p, m.from)));

interface Draft {
  readonly branch: string | null;
  readonly key: string;
  readonly parts: Part[];
  joinedByPullRequest: boolean;
}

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
  const codesOf = (d: Draft): ReadonlySet<string> => new Set(d.parts.flatMap((p) => marksIn(p).flatMap((m) => (m.code === null ? [] : [m.code]))));
  const byPullRequest = new Map<string, Draft>();
  // Việc có tên nhánh đứng trước, để đoạn không biết nhánh nối vào nó chứ không ngược lại.
  for (const d of [...drafts.values()].sort((a, b) => Number(a.branch === null) - Number(b.branch === null))) {
    let mine = d;
    for (const code of codesOf(d)) {
      const other = byPullRequest.get(code);
      if (other === undefined) byPullRequest.set(code, mine);
      // Hai nhánh khác tên mà cùng gắn một PR: một bên chỉ đang xem PR đó, không phải cùng việc.
      else if (other !== mine && (other.branch === null || mine.branch === null || other.branch === mine.branch)) {
        const [keep, gone] = other.branch === null && mine.branch !== null ? [mine, other] : [other, mine];
        keep.parts.push(...gone.parts);
        keep.joinedByPullRequest = true;
        drafts.delete(gone.key);
        for (const [c, x] of byPullRequest) if (x === gone) byPullRequest.set(c, keep);
        mine = keep;
      }
    }
  }
  return [...drafts.values()].map(itemOf).sort((a, b) => a.id.localeCompare(b.id));
}

function itemOf(d: Draft): WorkItem {
  const parts = [...d.parts].sort((a, b) => a.t0 + a.from - (b.t0 + b.from));
  const first = parts[0] as Part;
  /** Mốc thời gian thật của mọi thứ xảy ra trong các đoạn của việc này. */
  const inside = (of: (t: SessionTimeline) => readonly number[]): readonly number[] => parts.flatMap((p) => of(p.timeline).filter((x) => inPart(p, x)).map((x) => p.t0 + x)).sort((a, b) => a - b);
  const pull = parts.flatMap((p) => marksIn(p).map((m) => ({ evidence: m.evidence, at: m.at === null ? null : p.t0 + m.at })));
  const timed = pull.flatMap((m) => (m.at === null ? [] : [{ ...m, at: m.at }])).sort((a, b) => a.at - b.at);
  const pr = timed.find((m) => m.evidence === "created") ?? timed[0];
  const base = {
    id: codeOf(d.key),
    project: first.timeline.project,
    joinedBy: d.joinedByPullRequest ? ("pull_request" as const) : d.branch === null ? ("session" as const) : ("branch" as const),
    parts: parts.map((p) => ({ session: p.timeline.session, from: p.from, to: p.to })),
    pullRequest: pr?.evidence ?? pull[0]?.evidence ?? null,
  };
  const missing = (phasesMissing: Exclude<WorkItem["phasesMissing"], null>): WorkItem => ({ ...base, phases: [], phasesMissing, toPullRequestMs: null });
  if (first.timeline.startCut && first.from === 0) return missing("start_not_read");
  if (pr === undefined && pull.length > 0) return missing("pull_request_time_unknown");
  const edit = inside((t) => t.edits)[0];
  if (edit === undefined) return missing("no_edit");
  const check = inside((t) => t.commands.filter((c) => c.check && c.outcome !== "blocked" && c.outcome !== "refused").map((c) => c.start)).find((x) => x >= edit);

  const start = first.t0 + first.from;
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
  const before = phases.filter((p) => p.phase !== "after_pr").reduce<TimeTotals>((sum, p) => addTotals(sum, p.totals), NO_TIME);
  // PR có từ trước khi sửa dòng đầu tiên là làm tiếp trên PR cũ. Chỉ thấy session gắn với PR thì có thể mới mở PR đó ra xem.
  const measured = pr?.evidence === "created" && edit < pr.at && before.unknown <= MOSTLY_UNKNOWN * activeMs(before);
  return { ...base, phases, phasesMissing: null, toPullRequestMs: measured ? activeMs(before) : null };
}
