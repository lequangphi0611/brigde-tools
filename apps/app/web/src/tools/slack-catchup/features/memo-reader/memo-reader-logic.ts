import { channelTitle, formatCount, formatDate, vnDateTime } from "../../shared/format.ts";
import { channelReadProblem } from "../../shared/memo-labels.ts";
import { parseMemo, type Memo, type MemoChannel } from "../../shared/memo.ts";
import { coverageCopy, readerCopy } from "./memo-reader-copy.ts";

/** Logic thuần của trang đọc memo (177f): đọc JSON của API, xếp phần, nguồn, chỗ có thể sót, nhãn channel, kiểm link. */

// ---- Hợp đồng API (khai báo lại, web không import server) ----

export const NOTE_GROUPS = ["waiting_on_me", "decided", "deadline_scope_change", "open_issue", "fyi"] as const;
export type NoteGroup = (typeof NOTE_GROUPS)[number];

export interface MemoSource {
  readonly at: string | null;
  readonly link: string | null;
  readonly inThread: boolean;
}

export interface Point {
  readonly code: string;
  readonly channel: string;
  readonly group: NoteGroup;
  readonly text: string;
  readonly sources: readonly MemoSource[];
}

export interface Counts {
  readonly messages: number;
  readonly threadsRead: number;
  readonly threadsSkipped: number;
  readonly lookbackDays: number;
  readonly lookbackNeededDays: number;
  /** `null`: memo cũ không đếm. Không phải 0. */
  readonly messagesWithoutText: number | null;
}

export interface Summary {
  /** Số thread AI được đưa; `null`: không biết. */
  readonly threads: number | null;
  readonly truncated: number;
  readonly messagesUnsummarized: number;
  readonly messagesUncited: number;
  readonly discardedPoints: number;
  readonly threadsUnjudged: readonly MemoSource[];
  readonly threadsWithoutPoints: readonly MemoSource[];
}

export interface Mention {
  readonly channel: string;
  readonly kind: "tag" | "name";
  readonly covered: boolean;
  readonly source: MemoSource | null;
}

export interface MemoDetail {
  readonly merge: { readonly status: string; readonly discardedItems: number } | null;
  readonly items: ReadonlyArray<{ readonly group: NoteGroup; readonly text: string; readonly pointCodes: readonly string[] }>;
  readonly points: readonly Point[];
  readonly droppedPoints: readonly string[];
  readonly waitingMoved: readonly string[];
  readonly mentions: readonly Mention[];
  readonly coverage: ReadonlyArray<{ readonly channel: string; readonly counts: Counts | null; readonly summary: Summary | null }>;
}

export interface MemoRead {
  readonly memo: Memo;
  readonly detail: MemoDetail | null;
}

/** Sai cấu trúc thì ném (trang báo không tải được); mã lạ thì về câu chung. */
const fail = (): never => {
  throw new Error("memo sai dạng");
};
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : fail());
const list = <T>(v: unknown, parse: (item: unknown) => T): T[] => (Array.isArray(v) ? v.map(parse) : fail());
const text = (v: unknown): string => (typeof v === "string" ? v : fail());
const count = (v: unknown): number => (typeof v === "number" ? v : fail());
const textOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const group = (v: unknown): NoteGroup => NOTE_GROUPS.find((g) => g === v) ?? "fyi";

const source = (raw: unknown): MemoSource => {
  const o = obj(raw);
  return { at: textOrNull(o.at), link: textOrNull(o.link), inThread: o.inThread === true };
};

const counts = (raw: unknown): Counts => {
  const o = obj(raw);
  return {
    messages: count(o.messages),
    threadsRead: count(o.threadsRead),
    threadsSkipped: count(o.threadsSkipped),
    lookbackDays: count(o.lookbackDays),
    lookbackNeededDays: count(o.lookbackNeededDays),
    messagesWithoutText: typeof o.messagesWithoutText === "number" ? o.messagesWithoutText : null,
  };
};

const summary = (raw: unknown): Summary => {
  const o = obj(raw);
  return {
    threads: typeof o.threads === "number" ? o.threads : null,
    truncated: count(o.truncated),
    messagesUnsummarized: count(o.messagesUnsummarized),
    messagesUncited: count(o.messagesUncited),
    discardedPoints: count(o.discardedPoints),
    threadsUnjudged: list(o.threadsUnjudged, source),
    threadsWithoutPoints: list(o.threadsWithoutPoints, source),
  };
};

export function parseDetail(raw: unknown): MemoDetail {
  const o = obj(raw);
  const merge = o.merge === null ? null : obj(o.merge);
  return {
    merge: merge === null ? null : { status: text(merge.status), discardedItems: count(merge.discardedItems) },
    items: list(o.items, (i) => {
      const item = obj(i);
      return { group: group(item.group), text: text(item.text), pointCodes: list(item.pointCodes, text) };
    }),
    points: list(o.points, (p) => {
      const point = obj(p);
      return { code: text(point.code), channel: text(point.channel), group: group(point.group), text: text(point.text), sources: list(point.sources, source) };
    }),
    droppedPoints: list(o.droppedPoints, text),
    waitingMoved: list(o.waitingMoved, text),
    mentions: list(o.mentions, (m) => {
      const mention = obj(m);
      return {
        channel: text(mention.channel),
        kind: mention.kind === "tag" ? ("tag" as const) : ("name" as const),
        covered: mention.covered === true,
        source: mention.source === null ? null : source(mention.source),
      };
    }),
    coverage: list(o.coverage, (c) => {
      const channel = obj(c);
      return {
        channel: text(channel.channel),
        counts: channel.counts === null ? null : counts(channel.counts),
        summary: channel.summary === null ? null : summary(channel.summary),
      };
    }),
  };
}

export function parseMemoRead(json: unknown): MemoRead {
  const o = obj(json);
  const read = { memo: parseMemo(o.memo) ?? fail(), detail: o.detail === null ? null : parseDetail(o.detail) };
  // Memo đã tóm mà không kèm nội dung là câu trả lời hỏng: thà báo không tải được còn hơn hiện như memo rỗng.
  if (read.detail === null && pageKind(read) === "content") fail();
  return read;
}

export function parseMemoList(json: unknown): readonly Memo[] {
  return list(obj(json).memos, (m) => parseMemo(m) ?? fail());
}

/** Id trên URL mà server có thể biết; còn lại là "không có memo này" mà không cần hỏi. */
export const isMemoId = (id: string): boolean => /^[1-9]\d{0,14}$/.test(id);

// ---- Link và giờ ----

/** Chỉ https tới slack.com hoặc *.slack.com (D-14: kiểm lại dù server đã kiểm); khác thì coi như không có link. */
export function safeSlackLink(link: string | null): string | null {
  if (link === null) return null;
  try {
    const url = new URL(link);
    const slack = url.hostname === "slack.com" || url.hostname.endsWith(".slack.com");
    return url.protocol === "https:" && slack && url.username === "" && url.password === "" ? link : null;
  } catch {
    return null;
  }
}

/** `dd/MM HH:mm` giờ Việt Nam; khác năm của ngày cuối memo thì kèm năm. */
export function sentTime(at: string | null, memoTo: string): string | null {
  const vn = at === null ? null : vnDateTime(at);
  if (vn === null) return null;
  const sameYear = vn.date.slice(6) === memoTo.slice(0, 4);
  return `${sameYear ? vn.date.slice(0, 5) : vn.date} ${vn.time}`;
}

export function originView(source: MemoSource | null, memoTo: string): { readonly href: string | null; readonly label: string } {
  const href = safeSlackLink(source?.link ?? null);
  const time = sentTime(source?.at ?? null, memoTo);
  if (href !== null) return { href, label: time ?? readerCopy.openUnknownTime };
  return { href, label: time === null ? readerCopy.unknownNoLink : readerCopy.noLink(time) };
}

const timeOrder = (a: MemoSource, b: MemoSource): number => (a.at ?? "\uffff").localeCompare(b.at ?? "\uffff");

// ---- Channel ----

export const channelPlace = (channel: MemoChannel): string => `${channelTitle(channel)} · ${channel.workspaceName}`;

export const isUnread = (channel: MemoChannel): boolean => channel.read !== null && channel.read !== "ok";

/** Một mục của dòng channel ở đầu trang và ở danh sách. */
export function channelLabel(channel: MemoChannel): { readonly text: string; readonly suffix: string; readonly unread: boolean } {
  const unread = isUnread(channel);
  const suffix = `${unread ? ` ${readerCopy.unreadSuffix}` : ""}${channel.workspaceRemoved ? ` ${readerCopy.removedSuffix}` : ""}`;
  return { text: channelPlace(channel), suffix, unread };
}

export interface ChannelName {
  /** `#tên`. */
  readonly title: string;
  /** `#tên · workspace`. */
  readonly place: string;
}

type Names = (label: string) => ChannelName;

function namesOf(memo: Memo): Names {
  const byLabel = new Map(memo.channels.map((c) => [c.label ?? "", { title: channelTitle(c), place: channelPlace(c) }]));
  return (label) => byLabel.get(label) ?? { title: readerCopy.unknownChannel, place: readerCopy.unknownChannel };
}

const LABEL = /#?(?<![\p{Script=Latin}\p{N}_])(ch[1-5])(?![\p{Script=Latin}\p{N}_])/gu;

/** Đổi nhãn `ch1`…`ch5` đứng riêng trong chữ AI thành tên channel có trong memo (D-13). Kết quả vẫn là chữ thường. */
export function withChannelNames(value: string, memo: Memo): string {
  const titles = new Map(memo.channels.map((c) => [c.label ?? "", channelTitle(c)]));
  // `#` AI tự thêm trước nhãn đi cùng nhãn: tên channel đã có `#`.
  return value.replace(LABEL, (found, label: string) => titles.get(label) ?? found);
}

// ---- Nội dung ----

export interface PointView extends Point {
  readonly name: ChannelName;
}

export interface ItemView {
  readonly key: string;
  readonly text: string;
  /** Mỗi channel của mục một nguồn (mục đang gập). */
  readonly heads: ReadonlyArray<{ readonly name: ChannelName; readonly label: string; readonly sources: readonly MemoSource[] }>;
  /** Số tin ngoài các nguồn đang hiện ở `heads`. */
  readonly more: number;
  /** Ý bên dưới, mở được. Rỗng ở memo chưa ghép (mục chính là ý, đã hiện đủ nguồn). */
  readonly points: readonly PointView[];
}

export interface UnsortedPoint extends PointView {
  /** Câu nói ý đang nằm ở đâu trong memo. */
  readonly where: string;
}

/** `merged`: memo đã ghép. `unmerged`: ghép lỗi, mục là chính các ý. `none`: không có ý nào để đọc. */
export type ContentMode = "merged" | "unmerged" | "none";

export interface Content {
  readonly mode: ContentMode;
  /** Theo năm nhóm; nhóm đang chờ luôn có (trừ `none`), nhóm khác rỗng thì bỏ. */
  readonly groups: ReadonlyArray<{ readonly group: NoteGroup; readonly items: readonly ItemView[] }>;
  readonly unsorted: readonly UnsortedPoint[];
  readonly dropped: readonly PointView[];
  readonly byChannel: ReadonlyArray<{ readonly label: string; readonly place: string; readonly points: readonly PointView[] }>;
}

/** Hợp nguồn của các ý, bỏ trùng theo channel và link, theo thời gian. */
function sourcesByChannel(points: readonly PointView[]): Array<{ label: string; name: ChannelName; sources: MemoSource[] }> {
  const channels = new Map<string, { label: string; name: ChannelName; seen: Set<string>; sources: MemoSource[] }>();
  for (const point of points) {
    const channel = channels.get(point.channel) ?? { label: point.channel, name: point.name, seen: new Set<string>(), sources: [] };
    channels.set(point.channel, channel);
    for (const source of point.sources) {
      const key = source.link ?? source.at;
      if (key !== null && channel.seen.has(key)) continue;
      if (key !== null) channel.seen.add(key);
      channel.sources.push(source);
    }
  }
  return [...channels.values()].map(({ label, name, sources }) => ({ label, name, sources: sources.sort(timeOrder) }));
}

/** Nguồn hiện khi gập: tin sớm nhất có link; không tin nào có link thì tin sớm nhất. */
const headSource = (sources: readonly MemoSource[]): MemoSource | undefined => sources.find((s) => safeSlackLink(s.link) !== null) ?? sources[0];

function itemView(key: string, value: string, points: readonly PointView[]): ItemView {
  const channels = sourcesByChannel(points);
  const heads = channels.map(({ label, name, sources }) => ({ label, name, sources: [headSource(sources)].filter((s): s is MemoSource => s !== undefined) }));
  const total = channels.reduce((n, c) => n + c.sources.length, 0);
  return { key, text: value, heads, more: total - heads.reduce((n, h) => n + h.sources.length, 0), points };
}

export function contentView(memo: Memo, detail: MemoDetail): Content {
  const names = namesOf(memo);
  const points = detail.points.map((p): PointView => ({ ...p, sources: [...p.sources].sort(timeOrder), text: withChannelNames(p.text, memo), name: names(p.channel) }));
  const byCode = new Map(points.map((p) => [p.code, p]));
  const found = (codes: readonly string[]): PointView[] => codes.flatMap((code) => byCode.get(code) ?? []);
  const merged = detail.merge?.status === "done";
  const mode: ContentMode = merged ? (detail.items.length > 0 || points.length > 0 ? "merged" : "none") : points.length > 0 ? "unmerged" : "none";
  if (mode === "none") return { mode, groups: [], unsorted: [], dropped: [], byChannel: [] };

  const items = (group: NoteGroup): ItemView[] =>
    mode === "merged"
      ? detail.items.flatMap((item, i) => (item.group === group ? [itemView(`item-${i}`, withChannelNames(item.text, memo), found(item.pointCodes))] : []))
      : points.filter((p) => p.group === group).map((p) => ({ ...itemView(p.code, p.text, [p]), heads: [{ name: p.name, label: p.channel, sources: p.sources }], more: 0, points: [] }));
  const groups = NOTE_GROUPS.map((group) => ({ group, items: items(group) })).filter((g) => g.group === "waiting_on_me" || g.items.length > 0);
  if (mode === "unmerged") return { mode, groups, unsorted: [], dropped: [], byChannel: [] };

  const waitingDropped = found(detail.droppedPoints).filter((p) => p.group === "waiting_on_me").map((p) => p.code);
  const unsortedCodes = new Set([...detail.waitingMoved, ...waitingDropped]);
  const unsorted = found([...unsortedCodes]).map((p): UnsortedPoint => {
    const item = detail.items.find((i) => i.pointCodes.includes(p.code));
    return { ...p, where: item === undefined ? readerCopy.notInMemo : readerCopy.movedTo(readerCopy.groups[item.group]) };
  });
  const dropped = found(detail.droppedPoints).filter((p) => !unsortedCodes.has(p.code));
  const byChannel = memo.channels.flatMap((c) => {
    const own = points.filter((p) => p.channel === c.label);
    return own.length === 0 ? [] : [{ label: c.label ?? "", place: channelPlace(c), points: own }];
  });
  return { mode, groups, unsorted, dropped, byChannel };
}

// ---- Tin nhắc tên ----

export interface MentionView extends Mention {
  readonly name: ChannelName;
}

export interface MentionsView {
  readonly total: number;
  /** Chưa có ý nào trên trang dẫn tới. */
  readonly uncovered: ReadonlyArray<{ readonly place: string; readonly mentions: readonly MentionView[] }>;
  readonly covered: ReadonlyArray<{ readonly place: string; readonly mentions: readonly MentionView[] }>;
  readonly uncoveredCount: number;
  readonly coveredCount: number;
}

export function mentionsView(memo: Memo, detail: MemoDetail): MentionsView {
  const names = namesOf(memo);
  // Ghép chưa xong thì server trả `covered = false` cho mọi tin dù ý đang hiện trên trang: so thêm link với nguồn của các ý.
  // Đã ghép thì tin server: ý trên trang có thể là ý bị rơi, không nằm trong memo.
  const points = detail.merge?.status === "done" ? [] : detail.points;
  const cited = new Set(points.flatMap((p) => p.sources.flatMap((s) => (s.link === null ? [] : [`${p.channel} ${s.link}`]))));
  const all = detail.mentions.map((m): MentionView => {
    const link = m.source?.link ?? null;
    return { ...m, covered: m.covered || (link !== null && cited.has(`${m.channel} ${link}`)), name: names(m.channel) };
  });
  const byChannel = (mentions: readonly MentionView[]) => {
    const grouped = new Map<string, MentionView[]>();
    for (const m of mentions) grouped.set(m.name.place, [...(grouped.get(m.name.place) ?? []), m]);
    return [...grouped].map(([place, items]) => ({ place, mentions: items }));
  };
  const uncovered = all.filter((m) => !m.covered);
  const covered = all.filter((m) => m.covered);
  return { total: all.length, uncovered: byChannel(uncovered), covered: byChannel(covered), uncoveredCount: uncovered.length, coveredCount: covered.length };
}

// ---- Đã đọc những gì ----

export interface CoverageKind {
  readonly kind: string;
  readonly text: string;
  readonly threads: readonly MemoSource[];
}

export interface ChannelCoverageView {
  readonly label: string;
  readonly channel: MemoChannel;
  readonly place: string;
  /** Có giá trị khi không đọc được channel: không kèm số nào. */
  readonly problem: { readonly message: string; readonly connect: boolean } | null;
  /** Số chỗ (loại) có thể sót. */
  readonly gapCount: number;
  /** Đọc được, không sót, có tin: hiện "Không thấy chỗ sót". */
  readonly clean: boolean;
  readonly line: string | null;
  readonly gaps: readonly CoverageKind[];
  readonly info: readonly CoverageKind[];
}

const kind = (name: string, value: string, threads: readonly MemoSource[] = []): CoverageKind => ({ kind: name, text: value, threads });

function channelCoverage(channel: MemoChannel, data: MemoDetail["coverage"][number] | undefined): ChannelCoverageView {
  const base = { label: channel.label ?? "", channel, place: channelPlace(channel), problem: null, gapCount: 0, clean: false, line: null, gaps: [], info: [] };
  if (channel.read !== null && isUnread(channel)) return { ...base, problem: channelReadProblem(channel.read, channel.workspaceName) };
  const counts = data?.counts ?? null;
  // Không có số liệu thì không nói là đã đọc đủ.
  if (counts === null) {
    const gaps = [kind("no_counts", coverageCopy.noCounts)];
    return { ...base, gapCount: gaps.length, line: coverageCopy.noCounts, gaps };
  }
  const summary = data?.summary ?? null;
  const n = formatCount;
  const { messages, threadsRead, threadsSkipped, lookbackDays, lookbackNeededDays, messagesWithoutText: withoutText } = counts;
  const gaps: CoverageKind[] = [];
  if (threadsSkipped > 0) gaps.push(kind("threads_skipped", coverageCopy.threadsSkipped(n(threadsSkipped))));
  if (lookbackNeededDays >= lookbackDays) gaps.push(kind("lookback", coverageCopy.lookback(n(lookbackDays))));
  if (summary === null) {
    if (messages > 0) gaps.push(kind("not_summarized", coverageCopy.notSummarized(n(messages))));
  } else {
    if (summary.truncated > 0) gaps.push(kind("truncated", coverageCopy.truncated(n(summary.truncated))));
    if (summary.messagesUnsummarized > 0) gaps.push(kind("messages_unsummarized", coverageCopy.unsummarized(n(summary.messagesUnsummarized))));
    if (summary.threadsUnjudged.length > 0) gaps.push(kind("threads_unjudged", coverageCopy.threadsUnjudged(n(summary.threadsUnjudged.length)), summary.threadsUnjudged));
    if (summary.discardedPoints > 0) gaps.push(kind("points_discarded", coverageCopy.pointsDiscarded(n(summary.discardedPoints))));
  }
  const info: CoverageKind[] = [];
  if (summary !== null && summary.threadsWithoutPoints.length > 0)
    info.push(kind("threads_without_points", coverageCopy.threadsWithoutPoints(n(summary.threadsWithoutPoints.length)), summary.threadsWithoutPoints));
  if (summary !== null && summary.messagesUncited > 0) info.push(kind("messages_uncited", coverageCopy.uncited(n(summary.messagesUncited))));

  // Chỉ có tin không có chữ cũng là một chỗ, có dòng riêng để số ở nhãn bằng số dòng mở ra (AC-22).
  if (messages === 0 && withoutText !== null && withoutText > 0) gaps.push(kind("without_text", coverageCopy.withoutText(n(withoutText))));
  return { ...base, gapCount: gaps.length, clean: gaps.length === 0 && messages > 0, line: channelLine(counts, summary), gaps, info };
}

function channelLine(counts: Counts, summary: Summary | null): string {
  const { messages, threadsRead, threadsSkipped, messagesWithoutText: withoutText } = counts;
  const m = formatCount(messages);
  const t = formatCount(threadsRead);
  let main: string;
  if (messages === 0) main = coverageCopy.noMessages;
  else if (summary === null) main = coverageCopy.lineNotSummarized(m, t);
  else if (threadsRead === 0) main = coverageCopy.lineNoThread(m);
  else if (summary.threadsWithoutPoints.length > 0) main = coverageCopy.lineEmptyThreads(m, t, formatCount(summary.threadsWithoutPoints.length));
  else {
    // Chỉ khẳng định khi mọi thread đã đọc đều được AI xét: thread chưa đọc, thread không có trả lời nào có chữ (thành tin lẻ),
    // thread chưa phán quyết hay tin chưa tóm thì chỉ đếm.
    const all = threadsSkipped === 0 && summary.threads === threadsRead && summary.threadsUnjudged.length === 0 && summary.messagesUnsummarized === 0;
    main = all ? coverageCopy.lineAllThreads(m, t) : coverageCopy.lineCounts(m, t);
  }
  return withoutText !== null && withoutText > 0 ? `${main} ${coverageCopy.withoutText(formatCount(withoutText))}` : main;
}

export function coverageView(memo: Memo, detail: MemoDetail): readonly ChannelCoverageView[] {
  return memo.channels.map((c) => channelCoverage(c, detail.coverage.find((x) => x.channel === c.label)));
}

/** Câu ở đầu trang về chỗ có thể sót (AC-15): dòng đúng đầu tiên. */
export function coverageSentence(memo: Memo, detail: MemoDetail, channels: readonly ChannelCoverageView[]): { readonly text: string; readonly gaps: boolean } {
  const n = memo.channels.length;
  const unread = channels.filter((c) => c.problem !== null).length;
  const gapped = channels.filter((c) => c.gapCount > 0).length;
  const merge = (detail.merge?.discardedItems ?? 0) > 0;
  const partial = memo.status === "partial";
  const gaps = unread > 0 || gapped > 0 || merge || partial;
  const say = (value: string) => ({ text: value, gaps });
  if (unread > 0) {
    if (gapped > 0) return say(coverageCopy.restGapped(n - unread, gapped));
    return say(merge ? coverageCopy.restMerge(n - unread) : coverageCopy.restClean(n - unread));
  }
  if (gapped > 0) return say(coverageCopy.gapped(gapped, n));
  if (merge) return say(coverageCopy.merge);
  return say(partial ? coverageCopy.noOtherGap : coverageCopy.allRead(n));
}

/** Số tin AI đã đọc: tổng tin trừ tin chưa tóm, chỉ của channel AI đã tóm. */
export const messagesReadByAi = (detail: MemoDetail): number =>
  detail.coverage.reduce((n, c) => n + (c.counts === null || c.summary === null ? 0 : Math.max(0, c.counts.messages - c.summary.messagesUnsummarized)), 0);

// ---- Trang hiện gì ----

/** `content`: có nội dung để đọc. `empty`: memo không có nội dung, nói vì sao. */
export function pageKind({ memo }: Pick<MemoRead, "memo">): "content" | "empty" {
  if (memo.status !== "done" && memo.status !== "partial") return "empty";
  return memo.status === "done" && memo.ai.calls === 0 ? "empty" : "content";
}

/** `dd/MM/yyyy – dd/MM/yyyy`. */
export const rangeOf = (memo: Pick<Memo, "from" | "to">): string => `${formatDate(memo.from)} – ${formatDate(memo.to)}`;
