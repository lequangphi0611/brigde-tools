/** Luật chọn câu của trang Lỗi (225, mục UI). Thuần: giờ lấy từ dữ liệu server, tên tool do nơi gọi đưa vào. */
import { mergedTold, tellText, toldState, type ToldState } from "../told.ts";
import type { ErrorGroupDto, ErrorOverviewDto, ErrorSource, OutageDto, RepeatedErrorDto, Service, SourceErrorsDto } from "./api.ts";
import { codeLabel, codeNote } from "./code-labels.ts";
import { errorsCopy as copy } from "./errors-copy.ts";
import { joinNames, recipientsOf } from "./people.ts";
import { clockText, fullDay, timeOf } from "./time-text.ts";

export type ToolName = (id: string) => string;
/** Tên tool trong câu "ở …": lỗi không thuộc tool nào thì là cả Bridge Tools. */
export const placeName = (id: string, toolName: ToolName): string => (id === "app" ? "Bridge Tools" : toolName(id));

/** Mỗi hệ hiện tối đa ngần này sự cố, gần nhất trước. */
const MAX_OUTAGES_SHOWN = 3;
/** Người hỏi thăm nêu tên tới ngần này; đông hơn thì đếm. */
const MAX_ASK_NAMES = 3;
export const KEY_REJECTED = "ai_failed:key_rejected";
const KEY_DENIED = "ai_failed:access_denied";
/** Key AI chung hỏng: chỉ admin sửa được, và sự cố đã qua chưa chắc là key đã ổn. */
export const KEY_PROBLEMS: ReadonlySet<string> = new Set([KEY_REJECTED, KEY_DENIED]);
/** Giới hạn nhịp tự hết: chỉ tính là chuyện của key khi sự cố còn đang diễn ra. */
const RATE_LIMITED = "ai_failed:rate_limited";
const rateLimitedNow = (o: OutageDto): boolean => o.ongoing && o.codes[0]?.code === RATE_LIMITED;
const GH_MISSING = "github_failed:gh_not_found";
const GH_SIGN_IN = ["github_failed:not_authenticated", "github_failed:scope_missing"];
/** Tài khoản GitHub chung hay công cụ gh trên máy chạy app: chỉ admin sửa được. */
export const GITHUB_SETUP: ReadonlySet<string> = new Set([...GH_SIGN_IN, GH_MISSING]);
/** Sự cố (xét mã nhiều nhất) mà người dùng chờ hay thử lại cũng không hết. */
export const needsAdmin = (outage: OutageDto): boolean => {
  const code = outage.codes[0]?.code ?? "";
  return KEY_PROBLEMS.has(code) || GITHUB_SETUP.has(code) || rateLimitedNow(outage);
};

export const isService = (source: ErrorSource): source is Service => source !== "input" && source !== "app";

export { joinNames, recipientsOf };

function causeText(source: ErrorSource, overview: ErrorOverviewDto): string {
  if (source === "app") return copy.isApp;
  if (source === "input") return copy.isInput;
  const service = copy.services[source];
  const [only, ...rest] = overview.outages.filter((o) => o.service === source);
  if (only === undefined || rest.length > 0) return copy.becauseOf(service);
  const from = clockText(only.from, overview.today);
  return only.ongoing ? copy.becauseSince(service, from) : copy.becauseBetween(service, from, clockText(only.to, overview.today));
}

export function headlineText(overview: ErrorOverviewDto): string {
  if (overview.weekTotal === 0) return copy.noneWeek;
  if (overview.total === 0) return copy.noneToday;
  // Việc app tự chạy lặp theo nhịp quét, không ai gặp: so theo phần có người.
  const counts = overview.sources.map((s) => ({ source: s.source, n: s.today - s.unattributed }));
  const sum = counts.reduce((n, c) => n + c.n, 0);
  const total = copy.total(overview.total);
  if (sum === 0) return `${total}, ${copy.allBackground}`;
  const top = counts.reduce((a, b) => (b.n > a.n ? b : a));
  if (top.n * 2 <= sum) return `${total}, ${copy.noMajority}`;
  const prefix = overview.sources.some((s) => s.unattributed > 0) ? copy.withPeople : "";
  return `${total}, ${prefix}${top.n === sum ? copy.all : copy.most} ${causeText(top.source, overview)}`;
}

const ownRows = (overview: ErrorOverviewDto): readonly RepeatedErrorDto[] => overview.repeated.filter((r) => r.kind === "input" && r.outage === null && r.othersToday === 0 && r.duringOutage === 0);

/** Đã báo ai về hệ của một dòng ở bảng nguồn (234): gộp mọi đợt hôm nay. `null`: không phải hệ ngoài, hay hôm nay không có đợt nào. */
export function sourceTold({ source, people }: SourceErrorsDto, overview: ErrorOverviewDto, viewer: string | null): ToldState | null {
  if (!isService(source)) return null;
  const outages = overview.outages.filter((o) => o.service === source);
  return outages.length === 0 ? null : toldState(people, mergedTold(outages), viewer, overview.today);
}

/** Người đầu trang bảo nên hỏi thăm: gặp lỗi thao tác của riêng họ, nhắn được. Cột "Nên làm gì" dùng cùng điều kiện. */
function peopleToAsk(overview: ErrorOverviewDto, viewer: string | null): readonly string[] {
  // Còn một dòng chưa hỏi thì vẫn nêu tên (234).
  const own = ownRows(overview).filter((r) => !r.toldAt);
  return [...new Set(recipientsOf(own.map((r) => r.person), viewer).map((p) => p.username))];
}

export function adviceText(overview: ErrorOverviewDto, viewer: string | null): string {
  const sentences: string[] = [];
  const hit = overview.sources.flatMap((s) => {
    const { source } = s;
    if (!isService(source) || !overview.outages.some((o) => o.service === source && o.ongoing && o.directPeople >= 2)) return [];
    const state = sourceTold(s, overview, viewer)!;
    const count = state.pending.length;
    return count === 0 ? [] : [{ service: copy.services[source], count, partial: state.told > 0 }];
  });
  const tell = tellText(hit);
  if (tell !== null) sentences.push(tell);
  const topCodes = overview.outages.map((o) => o.codes[0]?.code ?? "");
  if (topCodes.some((c) => KEY_PROBLEMS.has(c)) || overview.outages.some(rateLimitedNow)) sentences.push(copy.checkKey);
  if (topCodes.some((c) => GH_SIGN_IN.includes(c))) sentences.push(copy.checkGithub);
  if (topCodes.includes(GH_MISSING)) sentences.push(copy.installGh);
  const names = peopleToAsk(overview, viewer);
  if (names.length > 0) sentences.push(names.length > MAX_ASK_NAMES ? copy.askCount(names.length) : copy.ask(names.join(", ")));
  if (sentences.length > 0) return sentences.join(" ");
  // Đã từng báo hay hỏi: không còn việc nữa, khác với chưa từng có việc (234). Còn hệ báo dở (kể cả đợt đã qua) thì chưa phải hết việc.
  const states = overview.sources.flatMap((s) => sourceTold(s, overview, viewer) ?? []);
  const halfTold = states.some((s) => s.told > 0 && s.pending.length > 0);
  const done = !halfTold && (states.some((s) => s.told > 0) || ownRows(overview).some((r) => r.toldAt));
  return done ? copy.nobodyLeft : copy.nobody;
}

export function reasonOf(row: RepeatedErrorDto): { readonly main: string; readonly sub: string } {
  const text = copy.reasons;
  if (row.kind === "system" || row.kind === "web") return text.app;
  const { outage, count, duringOutage, othersToday } = row;
  if (outage !== null) return { main: text.outage(copy.services[outage]), sub: duringOutage === count ? text.allDuring(count) : text.someDuring(duringOutage, count) };
  if (othersToday > 0) return { main: text.shared, sub: text.others(othersToday) };
  if (duringOutage > 0) return { main: text.unclear, sub: text.fewDuring(duringOutage, count) };
  return text.own;
}

export interface TodoLine {
  readonly text: string;
  /** Câu kết thúc bằng link sang Cài đặt AI. */
  readonly fixLink?: true;
}

/** Ô "Nên làm gì" của một nguồn. */
export function sourceLines(source: SourceErrorsDto, overview: ErrorOverviewDto, viewer: string | null): readonly TodoLine[] {
  const text = copy.todo;
  const { today, unattributed } = source;
  if (today === 0) return [{ text: text.none }];
  if (source.source === "input") {
    // Danh sách lặp lại có người mà không ai cần hỏi thăm thì không nói gì thêm.
    const next = peopleToAsk(overview, viewer).length > 0 ? text.inputAsk : overview.repeated.length === 0 ? text.inputNone : null;
    return [{ text: text.input }, ...(next === null ? [] : [{ text: next }])];
  }
  if (source.source === "app") return [{ text: text.app }, ...(unattributed > 0 ? [{ text: text.appBackground(unattributed) }] : [])];

  const service = source.source;
  const at = (iso: string): string => clockText(iso, overview.today);
  const lines: TodoLine[] = overview.outages
    .filter((o) => o.service === service)
    .slice(0, MAX_OUTAGES_SHOWN)
    .map((o) => ({ text: o.ongoing ? text.ongoing(at(o.from), at(o.to)) : text.past(at(o.from), at(o.to), copy.services[service]) }));
  if (lines.length === 0) lines.push({ text: source.people.length > 0 ? text.scattered : text.backgroundOnly });
  const codes = new Set(source.errors.filter((e) => e.kind === "external").map((e) => e.code));
  if (codes.has(KEY_REJECTED) || codes.has(KEY_DENIED)) lines.push({ text: text.keyRejected, fixLink: true });
  if (overview.outages.some((o) => o.service === service && rateLimitedNow(o))) lines.push({ text: text.rateLimited });
  if (codes.has("ai_failed:timeout")) lines.push({ text: text.aiSlow });
  for (const [code, line] of Object.entries(text.github)) if (codes.has(code)) lines.push({ text: line });
  if (unattributed > 0) lines.push({ text: unattributed === today ? text.allBackground(unattributed) : text.background(unattributed) });
  return lines;
}

export interface CodeEntry {
  /** `null`: mã lạ, hiện nguyên mã. */
  readonly label: string | null;
  readonly note: string | null;
  readonly meta: string;
  /** Giờ bắt đầu, chỉ cho lỗi của app gặp từ 2 lần. */
  readonly starts: string | null;
}

export function codeEntry(group: ErrorGroupDto, source: ErrorSource, toolName: ToolName): CodeEntry {
  const { code, count, people, lastAt } = group;
  const meta = [
    toolName(group.tool),
    copy.code.times(count),
    people.length > 0 ? copy.code.people(people.length) : copy.code.background,
    (count > 1 ? copy.code.latest : copy.code.at)(timeOf(lastAt)),
  ].join(", ");
  return {
    label: codeLabel(code, group.kind, group.tool),
    note: codeNote(code, group.source),
    meta,
    starts: source === "app" && count > 1 ? copy.code.starts(group.times.map(timeOf).join(", ")) : null,
  };
}

/** Nội dung chép để gửi người viết app: không có tên ai. */
export function appCopyText(today: string, source: SourceErrorsDto, toolName: ToolName): string {
  const text = copy.report;
  const groups = source.errors.flatMap((g, i) => {
    const label = codeLabel(g.code, g.kind, g.tool);
    const times = g.times.map(timeOf);
    const last = timeOf(g.lastAt);
    return [
      `${i + 1}. ${g.code}${label === null ? "" : ` (${label})`}`,
      text.tool(toolName(g.tool), g.tool),
      text.where(g.source),
      g.people.length > 0 ? text.people(g.count, g.people.length) : text.background(g.count),
      `${text.times(times.join(", "))}${times.at(-1) === last ? "" : text.last(last)}`,
    ];
  });
  return [text.title(fullDay(today)), ...groups, ...(source.moreErrors > 0 ? [text.more(source.moreErrors)] : [])].join("\n");
}
