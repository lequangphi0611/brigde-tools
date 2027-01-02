/** Từng chỗ: huy hiệu, chữ, nút, thứ tự (226, mục UI "Từng chỗ"). */
import type { StatusTone } from "../../../shared/ui/StatusBadge.tsx";
import type { Service } from "../errors/api.ts";
import { clockText } from "../errors/time-text.ts";
import { toldState } from "../told.ts";
import type { ServiceDto, SpeedOverviewDto } from "./api.ts";
import { appChart, queueChart, serviceChart, type Chart } from "./chart-logic.ts";
import { measuredText, numberText, percentText, queueWaitText } from "./format.ts";
import { speedCopy as copy } from "./speed-copy.ts";
import { slowerThanUsual, slowRoutes, stalledToday, todayOf } from "./speed-logic.ts";

export type PlaceId = Service | "queue" | "app";

export interface PlaceLine {
  /** Phần số in đậm đầu câu. */
  readonly strong?: string;
  readonly text: string;
  /** Câu về board không ai mở (228): chữ thường, kèm link sang trang Dữ liệu. */
  readonly idleBoards?: true;
}

export interface PlaceView {
  readonly id: PlaceId;
  readonly name: string;
  readonly attention: boolean;
  readonly badge: { readonly text: string; readonly tone: StatusTone };
  /** 0: đỏ hoặc đang có sự cố; 1: cảnh báo hoặc tạm dừng; 2: còn lại. */
  readonly rank: number;
  readonly lines: readonly PlaceLine[];
  /** `null`: 7 ngày qua chưa có số đo. */
  readonly chart: Chart | null;
  /** Người nhận của nút "Báo N người"; `null` thì không có nút. */
  readonly message: { readonly service: Service; readonly people: ReadonlyArray<{ readonly userId: number; readonly username: string }>; readonly partial: boolean } | null;
  /** Dòng "đã báo" (234), đứng trên nút và link. */
  readonly told?: string | null;
  readonly errorsLink: boolean;
  readonly queueLink: boolean;
}

type Badge = Pick<PlaceView, "badge" | "rank">;
const badge = (text: string, tone: StatusTone, rank: number): Badge => ({ badge: { text, tone }, rank });
const over = badge(copy.badge.over, "failed", 0);
const ok = badge(copy.badge.ok, "ok", 2);

/** Mới vượt hay đã vượt, theo 6 ngày trước: `null` là ngày không có số đo, không tính là dưới ngưỡng. */
function historyLines(days: readonly { readonly over: boolean }[], measured: readonly boolean[]): PlaceLine[] {
  const past = days.slice(0, -1).filter((_, i) => measured[i]);
  if (past.length === 0) return [];
  const count = past.filter((d) => d.over).length;
  const full = past.length === days.length - 1;
  if (count === 0) return [{ text: full ? copy.history.newAll : copy.history.newSome(past.length) }];
  return [{ text: full ? copy.history.overAll(count) : copy.history.overSome(count, past.length) }];
}

function serviceBadge(service: ServiceDto): Badge {
  if (service.over) return over;
  if (service.outage !== null) return badge(copy.badge.outage, "warning", 0);
  return slowerThanUsual(service) !== null ? badge(copy.badge.slower, "warning", 1) : ok;
}

function callsLine({ over: isOver, now }: ServiceDto, from: string, limit: number): PlaceLine {
  const text = copy.service;
  const [failed, calls] = [numberText(now.failed), numberText(now.calls)];
  if (isOver && now.percent !== null) return { strong: percentText(now.percent, true, limit), text: text.over(from, failed, calls) };
  if (now.calls === 0) return { text: text.noCalls(from) };
  if (now.failed > 0) return { text: now.failed * 100 > limit * now.calls ? text.tooFew(from, failed, calls) : text.underLimit(from, failed, calls) };
  return { text: now.limited > 0 ? text.noneFailed(from, calls) : text.allOk(from, calls) };
}

function servicePlace(service: ServiceDto, data: SpeedOverviewDto, viewer: string | null): PlaceView {
  const text = copy.service;
  const { now, days, outage, service: id } = service;
  const name = copy.services[id];
  const at = (iso: string): string => clockText(iso, data.today);
  const lines: PlaceLine[] = [callsLine(service, at(now.from), data.thresholds.failedPercent)];
  if (now.limited > 0) lines.push({ text: text.limited(numberText(now.limited), name) });
  const slower = slowerThanUsual(service);
  if (slower !== null) lines.push({ text: text.slower(measuredText(slower.now), measuredText(slower.usual)) });
  const state = outage === null ? null : toldState(outage.people, outage.told, viewer, data.today);
  const people = state?.pending ?? [];
  const told = state?.told ?? 0;
  if (outage !== null) {
    const since = text.ongoing(at(outage.from), at(outage.to));
    if (outage.people.length === 0) lines.push({ text: since }, { text: text.backgroundOnly });
    else {
      const self = outage.people.some((p) => p.username === viewer);
      const locked = outage.people.filter((p) => p.locked && p.username !== viewer).length;
      lines.push({ text: [since, text.people(outage.people.length, self, locked), ...(people.length === 0 && told === 0 ? [text.noOneElse] : [])].join(" ") });
    }
  } else if (service.over) lines.push({ text: text.noOutage });
  if (service.over) {
    lines.push(...historyLines(days, days.map((d) => d.percent !== null)));
    // Hôm qua đã vượt thì lần hỏng đó đã có trên biểu đồ.
    if (!todayOf(days).over && days.at(-2)?.over !== true) lines.push({ text: text.midnight });
  }
  return {
    id,
    name,
    attention: service.attention,
    ...serviceBadge(service),
    lines,
    chart: serviceChart(service, data.thresholds),
    message: people.length === 0 ? null : { service: id, people, partial: told > 0 },
    told: state?.line ?? null,
    errorsLink: outage !== null,
    queueLink: false,
  };
}

function queuePlace({ queue, thresholds }: SpeedOverviewDto): PlaceView {
  const text = copy.queueText;
  const { paused, waiting, later, failed, failedOwnKey, longestWaitMs, days } = queue;
  const count = numberText(waiting);
  const longest = longestWaitMs === null ? null : queueWaitText(longestWaitMs, queue.over, thresholds.waitMinutes);
  const lines: PlaceLine[] = [];
  if (paused) lines.push({ text: text.paused(waiting === 0 ? null : count) });
  else if (queue.over && longest !== null) lines.push({ strong: longest, text: text.over(count) });
  else lines.push({ text: waiting > 0 ? text.waiting(count, longest) : text.none });
  // 228: chỉ đáng nói khi đang nghẽn.
  const idle = queue.over ? (queue.idleBoards ?? []) : [];
  if (idle.length > 0) {
    const boards = idle.map((b) => `${b.title || `Board #${b.seq}`} (${numberText(b.waiting)})`).join(", ");
    lines.push({ idleBoards: true, text: text.idleBoards(numberText(idle.reduce((n, b) => n + b.waiting, 0)), count, boards, idle.length === 1) });
  }
  if (later > 0) lines.push({ text: text.later(numberText(later)) });
  if (failed > 0) {
    lines.push({ text: failedOwnKey >= failed ? text.failedOwnKey(numberText(failed)) : text.failed(numberText(failed), failedOwnKey > 0 ? numberText(failedOwnKey) : null) });
  }
  if (queue.over) lines.push(...historyLines(days, days.map((d) => d.longestWaitMs !== null)));
  const state = queue.over
    ? over
    : paused
      ? badge(copy.badge.paused, "neutral", 1)
      : later > 0
        ? badge(copy.badge.retrying, "warning", 1)
        : failed > failedOwnKey
          ? badge(copy.badge.failed, "neutral", 2)
          : ok;
  return { id: "queue", name: copy.queue, attention: queue.over, ...state, lines, chart: queueChart(queue, thresholds), message: null, errorsLink: false, queueLink: queue.over || paused || later > 0 || failed > 0 };
}

function appPlace(data: SpeedOverviewDto): PlaceView {
  const text = copy.appText;
  const { app, thresholds } = data;
  const { requests, slow, percent, stalls, longestStallMs, over: todayOver } = todayOf(app.days);
  const slowOnes = slowRoutes(data);
  const lines: PlaceLine[] = [];
  if (percent === null) lines.push({ text: text.noRequests });
  else {
    lines.push({ strong: percentText(percent, todayOver, thresholds.slowPercent), text: text.share(measuredText(thresholds.slowMs), numberText(slow), numberText(requests)) });
    if (!todayOver && slow * 100 > thresholds.slowPercent * requests) lines.push({ text: text.tooFew });
  }
  if (stalls > 0 && longestStallMs !== null) lines.push({ text: text.stalls(numberText(stalls), measuredText(longestStallMs)) });
  if (slowOnes.length > 0) lines.push({ text: text.slowRoutes(slowOnes.length) });
  else if (app.over) lines.push({ text: text.seeRoutes });
  if (app.over) lines.push(...historyLines(app.days, app.days.map((d) => d.percent !== null)));
  lines.push({ text: text.excludes });
  const state = app.over
    ? over
    : slowOnes.length > 0
      ? badge(copy.badge.slowRoute, "warning", 1)
      : stalledToday(data)
        ? badge(copy.badge.stalled, "warning", 1)
        : app.days.every((d) => d.percent === null)
          ? badge(copy.badge.noData, "neutral", 2)
          : ok;
  return { id: "app", name: copy.app, attention: app.over, ...state, lines, chart: appChart(app.days, thresholds), message: null, errorsLink: false, queueLink: false };
}

/** Chỗ đỏ trước, rồi cảnh báo, rồi còn lại; trong mỗi nhóm: hệ ngoài (theo thứ tự API), hàng đợi, app. */
export const placesOf = (data: SpeedOverviewDto, viewer: string | null): PlaceView[] =>
  [...data.services.map((s) => servicePlace(s, data, viewer)), queuePlace(data), appPlace(data)].sort((a, b) => a.rank - b.rank);
