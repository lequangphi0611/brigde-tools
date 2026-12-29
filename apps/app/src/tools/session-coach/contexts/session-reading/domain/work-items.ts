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
  /** Không rõ câu nào giao việc này. */
  readonly unclear: boolean;
}

interface Run {
  readonly branch: string | null;
  from: number;
  to: number;
  unclear: boolean;
}

const SOON_MS = 2 * 60_000;
/**
 * Từ nhánh của việc trước sang nhánh của việc sau, có hoặc không ghé nhánh chung trong `[gapFrom, gapTo)`: việc sau bắt đầu từ lúc nào.
 * `null`: có nhiều câu có thể là câu giao việc, không có câu nào, hoặc sau câu đó vẫn còn làm việc cũ. Đoán thì hụt hoặc thừa cả một đoạn dài.
 */
function handOver(t: SessionTimeline, before: Run, gapFrom: number, gapTo: number, firstRun: boolean): number | null {
  const between = (xs: readonly number[], from: number, to: number): readonly number[] => xs.filter((x) => x >= from && x < to);
  // Theo lúc gọi lệnh: `gh pr create && git checkout -b việc-kế` thì PR xong đúng lúc sang nhánh.
  const shipped = t.pullRequests.filter((p) => p.evidence === "created" && p.from !== null && p.from >= before.from && p.from < gapFrom).at(-1)?.at ?? null;
  const edited = between(t.edits, before.from, gapFrom).at(-1) ?? null;
  const onOld = between(t.prompts, shipped ?? edited ?? before.from, gapFrom);
  const onShared = between(t.prompts, gapFrom, gapTo);
  // Mở session khi repo còn đứng ở nhánh cũ mà chưa sửa gì ở đó: cả đoạn là của việc sau.
  if (shipped === null && edited === null && firstRun && onOld.length <= 1 && onShared.length === 0) return before.from;
  if (onOld.length === 0 && onShared.length > 0) return onShared[0] as number;
  if (shipped === null || onOld.length > 1 || onShared.length > 0) return null;
  // "Làm A rồi B": không có câu nào ở giữa thì khoảng chờ CI, sửa CI của A trông y hệt lúc đọc code cho B.
  const start = onOld[0] ?? (gapFrom - shipped <= SOON_MS ? shipped : null);
  return start === null || t.edits.some((e) => e > start && e <= gapFrom) ? null : start;
}

/**
 * Chia một session theo nhánh git. Phần ở nhánh chung ngay trước khi sang nhánh mới là lúc nhận task, nên thuộc việc của nhánh mới, tính từ câu
 * đầu tiên user gõ ở đó. Quay về nhánh chung rồi user gõ tiếp mà không sang nhánh nào thì phần sau câu ấy không thuộc việc nào biết được.
 */
function partsOf(timeline: SessionTimeline, marks: readonly BranchMark[]): readonly Part[] {
  const t0 = Date.parse(timeline.startedAt);
  const end = Date.parse(timeline.endedAt) - t0;
  const runs: Run[] = [];
  for (const m of marks) {
    const branch = taskBranch(m.branch);
    const p = runs.at(-1);
    if (p !== undefined && p.branch === branch) continue;
    if (p !== undefined) p.to = m.at - t0;
    runs.push({ branch, from: p === undefined ? 0 : m.at - t0, to: end, unclear: false });
  }
  if (runs.every((r) => r.branch === null)) return [{ timeline, t0, branch: null, from: 0, to: end, last: true, alone: true, unclear: false }];
  const split = (before: Run, after: Run, gapFrom: number, gapTo: number, firstRun: boolean): void => {
    const start = handOver(timeline, before, gapFrom, gapTo, firstRun);
    before.to = start ?? gapFrom;
    after.from = before.to;
    after.unclear = start === null;
  };
  for (const [i, r] of runs.entries()) {
    const [before, after] = [runs[i - 1], runs[i + 1]];
    if (r.branch !== null) {
      if (before !== undefined && before.branch !== null) split(before, r, r.from, r.from, i === 1);
      continue;
    }
    if (before === undefined) {
      if (after !== undefined) after.from = r.from;
      continue;
    }
    const asked = timeline.prompts.find((p) => p >= r.from && p < r.to);
    if (after !== undefined && after.branch !== before.branch) split(before, after, r.from, r.to, i === 1);
    else {
      before.to = asked ?? r.to;
      if (after !== undefined) after.from = before.to;
    }
  }
  const own = runs.filter((r) => r.branch !== null && r.to > r.from);
  return own.map((r) => ({ timeline, t0, branch: r.branch, from: r.from, to: r.to, last: r.to === end, alone: own.length === 1, unclear: r.unclear }));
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
  if (parts.some((p) => p.timeline.startCut && p.from === 0)) return missing("start_not_read");
  if (parts.some((p) => p.unclear && p.t0 + p.from < (pr?.at ?? Number.POSITIVE_INFINITY))) return missing("start_unclear");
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
  // Không biết nhánh mà tạo nhiều PR thì là nhiều việc, không có một con số chung.
  const several = d.branch === null && new Set(timed.filter((m) => m.evidence === "created").map((m) => m.at)).size > 1;
  const measured = !several && pr?.evidence === "created" && edit < pr.at && before.unknown <= MOSTLY_UNKNOWN * activeMs(before);
  return { ...base, phases, phasesMissing: null, toPullRequestMs: measured ? activeMs(before) : null };
}
