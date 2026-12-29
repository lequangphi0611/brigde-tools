import { DOSSIER_VERSION, type AgentWork, type DossierEntry, type DossierReason, type ElsewhereNote, type SessionDossier, type Speaker, type SpokenEntry, type TimeEntry } from "../../../shared/dossier/session-dossier.ts";
import type { CommandRun, ReviewCandidate, RunOutcome, SessionTimeline, WorkItem } from "../../../shared/timeline/session-timeline.ts";
import type { DossierFacts } from "../../../shared/dossier/dossier-facts.ts";
import { factsOf } from "./dossier-facts.ts";
import { corrects, dossierText, spokenLine } from "./dossier-text.ts";
import { PrivateTerms } from "./private-terms.ts";
import { groupPrompts } from "./prompt-groups.ts";
import { maskSpoken } from "./secret-mask.ts";
import { cuesOf, type SpokenItem } from "./spoken-collector.ts";
import { isKnownWord } from "./known-words.ts";

/** Trần (212 AC-4). Cấu hình Claude CLI của app nhận 30 000 ký tự mỗi lần gọi; phần còn lại dành cho lời dẫn của 203. */
export const DOSSIER_CHARS = 24_000;
export const EXCERPT_LIMIT: Readonly<Record<Speaker, number>> = { user: 300, claude: 240, brief: 300 };
export const ELSEWHERE_CHARS = 160;
export const MAX_ELSEWHERE = 12;
const MAX_ELSEWHERE_PER_SESSION = 3;
const MAX_TIME_ENTRIES = 90;
const MAX_AGENTS = 20;
const MAX_REASONS = 12;
const REPEATED_SESSIONS = 3;
const MINUTE = 60_000;

export interface DossierInput {
  readonly timeline: SessionTimeline;
  readonly items: readonly WorkItem[];
  readonly candidate: ReviewCandidate | null;
  /** Đã được so với các session khác. */
  readonly assessed: boolean;
  /** Các session đem so được của cùng nguồn, **không** kể session này. */
  readonly others: readonly SessionTimeline[];
  readonly spoken: readonly SpokenItem[];
  /** Câu của user ở mọi session đã qua kiểm dự án, **không** kể session này. */
  readonly elsewhere: readonly SpokenItem[];
  /** `#băm` → tên thật. */
  readonly names: ReadonlyMap<string, string>;
  /** Từ admin khai. */
  readonly declared: readonly string[];
  /** Tên tool tự biết: dự án, tài khoản máy, repo, nhánh. */
  readonly discovered: readonly string[];
}

export interface BuiltDossier {
  readonly dossier: SessionDossier;
  /** Đúng từng ký tự AI sẽ nhận. */
  readonly text: string;
  /** Bí danh → tên thật. Chỉ hiện trên máy admin. */
  readonly aliases: ReadonlyMap<string, string>;
  /** Số đo để code viết và kiểm phát hiện (203). Không gửi AI. */
  readonly facts: DossierFacts;
}

/** Mã `loại#băm` thành `loại-số`: băm ngắn, đoán được tên thì kiểm được. Đánh số theo thứ tự gặp. `make x` và `pnpm x` là hai lệnh nên hai bí danh. */
class Aliases {
  private readonly byCode = new Map<string, string>();
  /** Nhãn trong hồ sơ → nhãn gốc. */
  readonly labels = new Map<string, string>();

  of(label: string): string {
    const shown = this.aliased(label);
    this.labels.set(shown, label);
    return shown;
  }

  private aliased(label: string): string {
    return label.replace(/([A-Za-z][A-Za-z-]{0,20})?#([0-9a-f]{8})/g, (_m, kind: string | undefined, code: string) => {
      const key = `${(kind ?? "name").toLowerCase()}#${code}`;
      let alias = this.byCode.get(key);
      if (alias === undefined) this.byCode.set(key, (alias = `${key.slice(0, key.indexOf("#"))}-${this.byCode.size + 1}`));
      return alias;
    });
  }

  real(names: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
    return new Map([...this.byCode].flatMap(([key, alias]) => {
      const name = names.get(key.slice(key.indexOf("#")));
      return name === undefined ? [] : [[alias, name] as const];
    }));
  }
}

/** Rải đều `count` phần tử trên cả danh sách, để cắt bớt mà vẫn thấy đầu, giữa, cuối session. */
function spread<T>(xs: readonly T[], count: number): readonly T[] {
  if (count >= xs.length) return xs;
  return Array.from({ length: count }, (_, i) => xs[Math.floor((i * xs.length) / count)] as T);
}

type Draft<T> = Omit<T, "id">;

/** Khoảng dưới một phút gộp vào phần Claude làm việc quanh nó; khoảng chờ dài hơn không bao giờ bị gộp hay đổi tên. */
function timeEntries(t: SessionTimeline, aliases: Aliases): { readonly entries: ReadonlyArray<Draft<TimeEntry>>; readonly omitted: number; readonly omittedMs: number } {
  const outcomeOf = (start: number, end: number, label: string | null): { readonly outcome: RunOutcome | null; readonly red: boolean } => {
    const runs = t.commands.filter((c: CommandRun) => !c.inAgent && c.start < end && c.start + (c.ms ?? 1) > start && (label === null || c.label === label));
    const outcomes = new Set(runs.map((r) => r.outcome));
    // Hai lần chạy dính liền, một xanh một đỏ: không gán kết quả nào cho cả khoảng.
    return { outcome: outcomes.size === 1 ? ([...outcomes][0] as RunOutcome) : null, red: runs.some((r) => r.check && r.outcome === "failed") };
  };
  const all: Array<Draft<TimeEntry> & { readonly red: boolean }> = [];
  let hidden = 0;
  let work: { at: number; ms: number; shortRuns: number } | null = null;
  const close = (): void => {
    if (work === null) return;
    if (work.ms >= MINUTE || work.shortRuns > 0) all.push({ kind: "time", at: work.at, ms: work.ms, what: "claude", label: null, outcome: null, why: null, shortRuns: work.shortRuns, red: false });
    else hidden += work.ms;
    work = null;
  };
  for (const s of t.segments) {
    const { outcome, red } = s.kind === "command" ? outcomeOf(s.start, s.start + s.ms, s.label) : { outcome: null, red: false };
    // Lần đỏ luôn đứng riêng, dù ngắn: đó là bằng chứng của vòng sửa rồi chạy lại.
    if (s.kind === "claude" || (s.ms < MINUTE && !red)) {
      work ??= { at: s.start, ms: 0, shortRuns: 0 };
      work.ms += s.ms;
      if (s.kind === "command") work.shortRuns++;
      continue;
    }
    close();
    all.push({ kind: "time", at: s.start, ms: s.ms, what: s.kind, label: s.label === null ? null : aliases.of(s.label), outcome, why: s.why, shortRuns: 0, red });
  }
  close();
  // Quá nhiều thì giữ khoảng dài nhất, một phần chỗ dành cho lần đỏ, và nói rõ đã bỏ bao nhiêu phút.
  const longest = [...all].sort((a, b) => b.ms - a.ms || a.at - b.at);
  const kept = new Set(all.length <= MAX_TIME_ENTRIES ? all : [...longest.filter((e) => e.red).slice(0, MAX_TIME_ENTRIES / 3), ...longest].filter((e, i, xs) => xs.indexOf(e) === i).slice(0, MAX_TIME_ENTRIES));
  const dropped = all.filter((e) => !kept.has(e));
  return { entries: all.filter((e) => kept.has(e)).map(({ red: _red, ...e }) => e), omitted: dropped.length, omittedMs: dropped.reduce((n, e) => n + e.ms, hidden) };
}

interface Repeats {
  /** Câu trong session này → số session khác có câu giống. */
  readonly others: ReadonlyMap<SpokenItem, number>;
  readonly notes: ReadonlyArray<{ readonly item: SpokenItem; readonly sessions: ReadonlySet<string>; readonly like: SpokenItem | null }>;
}

/** So bằng mặt chữ như 201: nhắc cùng một điều bằng lời khác thì chỉ AI mới nối được, nên câu có vẻ là lời nhắc vẫn được đưa kèm. */
function repeats(own: readonly SpokenItem[], elsewhere: readonly SpokenItem[]): Repeats {
  const newestFirst = [...own, ...[...elsewhere].sort((a, b) => b.at - a.at || a.session.localeCompare(b.session))];
  const { groups } = groupPrompts(newestFirst.flatMap((item) => (item.compare === null ? [] : [{ prompt: item.compare, item }])));
  const mine = new Set(own);
  const others = new Map<SpokenItem, number>();
  const notes: Array<{ item: SpokenItem; sessions: ReadonlySet<string>; like: SpokenItem | null }> = [];
  for (const g of groups) {
    const away = g.filter((x) => !mine.has(x));
    if (away.length === 0) continue;
    const here = g.filter((x) => mine.has(x));
    const sessions = new Set(away.map((x) => x.session));
    for (const x of here) others.set(x, sessions.size);
    const item = away.find((x) => cuesOf(x, true).length > 0) ?? away[0];
    if (item !== undefined && (here.length > 0 || cuesOf(item, true).length > 0 || sessions.size >= REPEATED_SESSIONS)) notes.push({ item, sessions, like: here[0] ?? null });
  }
  notes.sort((a, b) => Number(b.like !== null) - Number(a.like !== null) || Number(cuesOf(b.item, true).length > 0) - Number(cuesOf(a.item, true).length > 0) || b.sessions.size - a.sessions.size || b.item.at - a.item.at || a.item.session.localeCompare(b.item.session));
  return { others, notes };
}

const RANKS = [0, 1, 2, 3, 4, 5];
/** Thứ tự giữ khi vượt trần (212 AC-4): số nhỏ được giữ trước. */
function rankOf(items: readonly SpokenItem[], i: number, cued: (x: SpokenItem) => boolean): number {
  const x = items[i] as SpokenItem;
  if (x.by === "user") return cued(x) ? 0 : 2;
  if (x.by === "brief") return 3;
  const next = items.slice(i + 1, i + 50).find((y) => y.by !== "brief");
  // Câu Claude nói ngay trước một lời sửa cho biết user sửa điều gì.
  if (next?.by === "user" && cued(next)) return 1;
  return next === undefined || next.by === "user" ? 4 : 5;
}

/** Lời giao việc và lần gọi agent đi theo cùng thứ tự; hai agent gọi cùng lúc có cùng giờ nên không chỉ so giờ. */
function agentsOf(briefs: readonly SpokenItem[], agents: readonly AgentWork[], t0: number): ReadonlyMap<SpokenItem, string> {
  const free = [...agents];
  const out = new Map<SpokenItem, string>();
  for (const b of briefs) {
    const at = free.findIndex((a) => Math.abs(a.at - (b.at - t0)) < 1);
    if (at >= 0) out.set(b, (free.splice(at, 1)[0] as AgentWork).label);
  }
  return out;
}

export function buildDossier(input: DossierInput): BuiltDossier {
  const { timeline: t, spoken } = input;
  const t0 = Date.parse(t.startedAt);
  const aliases = new Aliases();
  const time = timeEntries(t, aliases);
  const agents = t.agents.map((a): AgentWork => ({ label: aliases.of(a.label), at: a.start, background: a.background, ms: a.ms, outcome: a.outcome }));
  const found = [...(input.candidate?.reasons ?? [])].sort((a, b) => b.ms - a.ms);
  const reasons = found.slice(0, MAX_REASONS).map((r) => ({ ...r, label: r.label === null ? null : aliases.of(r.label) }));

  const real = aliases.real(input.names);
  const terms = new PrivateTerms();
  for (const d of input.declared) terms.declare(d);
  for (const d of input.discovered) terms.discover(d);
  // Một tên có thể có hai bí danh; trong câu nói thì không biết là lệnh nào, lấy cái gặp trước.
  const codes = new Map([...real].reverse().map(([alias, name]) => [name, alias]));
  // Tên trùng một từ thường (`make deploy`) thì để nguyên trong câu: che thì câu nào có chữ "deploy" cũng mất nghĩa.
  for (const name of new Set(input.names.values())) if (!isKnownWord(name)) terms.discover(name, codes.has(name) ? `[${codes.get(name) as string}]` : undefined);

  const users = spoken.filter((x) => x.by === "user");
  const { others, notes } = repeats(users, input.elsewhere);
  const cues = new Map(users.map((x) => [x, [...cuesOf(x, !t.startCut), ...((others.get(x) ?? 0) + 1 >= REPEATED_SESSIONS ? (["repeated"] as const) : [])]]));
  const isCued = (x: SpokenItem): boolean => corrects(cues.get(x) ?? []);
  const receivers = agentsOf(spoken.filter((x) => x.by === "brief"), agents, t0);
  const length = Date.parse(t.endedAt) - t0;
  const entryOf = (x: SpokenItem): Draft<SpokenEntry> => {
    const at = Math.min(length, Math.max(0, x.at - t0));
    const m = maskSpoken(x.draft, EXCERPT_LIMIT[x.by], terms);
    return { kind: "spoken", at, by: x.by, excerpt: m.text, withheld: m.withheld, cut: m.cut, cues: cues.get(x) ?? [], agent: receivers.get(x) ?? null };
  };

  const elsewhere: Array<Omit<ElsewhereNote, "id" | "like" | "sessions"> & { readonly like: SpokenItem | null; readonly sessions: ReadonlySet<string> }> = [];
  const perSession = new Map<string, number>();
  for (const n of notes) {
    if (elsewhere.length === MAX_ELSEWHERE) break;
    const used = perSession.get(n.item.session) ?? 0;
    if (used >= MAX_ELSEWHERE_PER_SESSION) continue;
    const m = maskSpoken(n.item.draft, ELSEWHERE_CHARS, terms);
    if (m.text === null) continue;
    perSession.set(n.item.session, used + 1);
    elsewhere.push({ excerpt: m.text, cut: m.cut, sessions: n.sessions, like: n.like });
  }

  const all = spoken.map((item, i) => ({ item, rank: rankOf(spoken, i, isCued) }));
  const assemble = (kept: ReadonlyMap<SpokenItem, Draft<SpokenEntry>>): SessionDossier => {
    const drafts = [
      ...time.entries.map((e, i) => ({ e: e as Draft<DossierEntry>, item: null as SpokenItem | null, order: i })),
      ...spoken.flatMap((item, i) => {
        const e = kept.get(item);
        return e === undefined ? [] : [{ e: e as Draft<DossierEntry>, item, order: i }];
      }),
    ].sort((a, b) => a.e.at - b.e.at || Number(a.item === null) - Number(b.item === null) || a.order - b.order);
    const ids = new Map<SpokenItem, string>();
    const entries = drafts.map(({ e, item }, i) => {
      const id = `d${i + 1}`;
      if (item !== null) ids.set(item, id);
      return { id, ...e } as DossierEntry;
    });
    const missing = (by: Speaker): number => spoken.filter((x) => x.by === by && !kept.has(x)).length;
    // Session có thể thuộc nhiều việc: lấy việc chứa nhiều thời gian của nó nhất.
    const size = (w: WorkItem): number => w.parts.filter((p) => p.session === t.session).reduce((n, p) => n + p.to - p.from, 0);
    const work = [...input.items].filter((w) => size(w) > 0).sort((a, b) => size(b) - size(a))[0];
    return {
      version: DOSSIER_VERSION,
      ms: length,
      totals: t.totals,
      startCut: t.startCut,
      pullRequest: t.pullRequests.some((p) => p.evidence === "created") ? "created" : t.pullRequests.length > 0 ? "linked" : null,
      work: work === undefined ? null : { sessions: new Set(work.parts.map((p) => p.session)).size, phases: work.phases, phasesMissing: work.phasesMissing, toPullRequestMs: work.toPullRequestMs },
      reasons: reasons.map((r): DossierReason => ({ ...r, entries: r.label === null ? [] : entries.flatMap((e) => (e.kind === "time" && e.label === r.label ? [e.id] : [])).slice(0, 8) })),
      assessed: input.assessed,
      agents: agents.slice(0, MAX_AGENTS),
      entries,
      elsewhere: elsewhere.map((n, i) => ({ id: `n${i + 1}`, excerpt: n.excerpt, cut: n.cut, sessions: n.sessions.size, like: n.like === null ? null : (ids.get(n.like) ?? null) })),
      omitted: { user: missing("user"), claude: missing("claude"), brief: missing("brief"), corrections: users.filter((x) => isCued(x) && !kept.has(x)).length, reasons: found.length - reasons.length, time: time.omitted, timeMs: time.omittedMs, agents: Math.max(0, agents.length - MAX_AGENTS) },
    };
  };

  // Phần khung có trước; câu chữ lấp vào chỗ còn lại theo thứ tự ưu tiên.
  const kept = new Map<SpokenItem, Draft<SpokenEntry>>();
  let left = DOSSIER_CHARS - dossierText(assemble(kept)).length - 400;
  for (const rank of RANKS) {
    const wanted = all.filter((x) => x.rank === rank).map((x) => x.item);
    const longest = EXCERPT_LIMIT.user + 80;
    // Nhiều câu hơn chỗ trống rất nhiều thì chọn rải đều trước rồi mới che.
    const picked = spread(wanted, Math.ceil(Math.max(0, left) / 40)).map((item) => ({ item, e: entryOf(item) }));
    const cost = (e: Draft<SpokenEntry>): number => spokenLine({ id: "d999", ...e }).length + 1;
    const need = picked.reduce((n, x) => n + cost(x.e), 0);
    for (const { item, e } of need <= left ? picked : spread(picked, Math.floor((picked.length * Math.max(0, left)) / need))) {
      if (cost(e) > left) continue;
      kept.set(item, e);
      left -= cost(e);
    }
    if (left < longest / 4) break;
  }
  let dossier = assemble(kept);
  let text = dossierText(dossier);
  // Phòng hờ: khung lớn hơn dự tính thì bỏ bớt câu ít quan trọng nhất tới khi vừa.
  const byRank = [...all].sort((a, b) => b.rank - a.rank).map((x) => x.item);
  while (text.length > DOSSIER_CHARS && kept.size > 0) {
    const gone = byRank.filter((x) => kept.has(x)).slice(0, 10);
    for (const x of gone) kept.delete(x);
    dossier = assemble(kept);
    text = dossierText(dossier);
  }
  const numbers = new Map([...new Set(elsewhere.flatMap((n) => [...n.sessions]))].map((id, i) => [id, i + 1]));
  const noteSessions = Object.fromEntries(elsewhere.map((n, i) => [`n${i + 1}`, [...n.sessions].map((id) => numbers.get(id) as number)]));
  return { dossier, text, aliases: real, facts: factsOf(t, input.others, aliases.labels, noteSessions) };
}

