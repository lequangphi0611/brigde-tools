import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { addVnDays, vnDateOf, vnDayBounds, type VnDate } from "../../../shared/vn-date.ts";
import { averageMsOf, isFailedOver, isSlowOver, isWaitOver, medianOf, percentOf, slowCount, sumTotals, windowNow, worstWindow, type SpeedThresholds } from "../domain/bottleneck.ts";
import type { MachineDay } from "../domain/machine.ts";
import { dayOfHour, hourOf, type SpeedDay, type SpeedHour, type SpeedSeries } from "../domain/speed.ts";
import type { UsageDay, UsagePeak } from "../domain/usage.ts";
import type { GetOngoingOutages, OutageView } from "./error-overview.ts";
import { APP_STALL, TRANSLATE_WAIT } from "./measure-machine.ts";
import type { SpeedRepository } from "./speed-repository.port.ts";
import type { SpeedThresholdSetting } from "./speed-thresholds.ts";
import type { TranslateQueue, TranslateQueueNow } from "./translate-queue.port.ts";
import type { UsageRepository } from "./usage-repository.port.ts";

/** Số ngày của biểu đồ, và của mỗi khoảng khi so máy; tính cả hôm nay. */
export const SPEED_WEEK_DAYS = 7;
/** Khoảng so sánh của máy bắt đầu cách đây ngần này ngày, tức là kết thúc 30 ngày trước. */
export const MACHINE_BEFORE_DAYS = 36;
export const MAX_SLOW_ROUTES = 10;

export interface AppSpeedDay {
  readonly day: VnDate;
  readonly requests: number;
  readonly slow: number;
  readonly percent: number | null;
  readonly over: boolean;
  /** Lần app đứng lâu nhất; `null` khi ngày đó không đo. */
  readonly longestStallMs: number | null;
  /** Số nhịp 5 phút có lần đứng dài hơn mốc chậm. */
  readonly stalls: number;
}

/** Một route trong `SPEED_WEEK_DAYS` ngày. Cố ý không có số theo giờ hay theo ngày: giờ gọi của route tin nhắn có thể là giờ một người đọc (ADR-0087). */
export interface SlowRoute {
  readonly tool: string;
  readonly route: string;
  readonly requests: number;
  readonly slow: number;
  readonly percent: number;
  readonly over: boolean;
  readonly averageMs: number;
  readonly longestMs: number;
}

export interface ServiceDay {
  readonly day: VnDate;
  readonly calls: number;
  readonly failed: number;
  readonly limited: number;
  readonly averageMs: number | null;
  /** Tỷ lệ hỏng của khoảng tệ nhất; 0 khi chưa đủ lần hỏng để nói; `null` khi không gọi lần nào. */
  readonly percent: number | null;
  /** Đầu khoảng tệ nhất; `null` khi không có, hoặc khi `percent` là của cả ngày. */
  readonly worstHour: string | null;
  readonly over: boolean;
}

export interface ServiceSpeed {
  readonly service: ExternalService;
  /** Vượt ngưỡng, hoặc đang có sự cố. */
  readonly attention: boolean;
  readonly over: boolean;
  readonly now: { readonly from: string; readonly calls: number; readonly failed: number; readonly limited: number; readonly percent: number | null; readonly averageMs: number | null; readonly longestMs: number | null };
  readonly days: readonly ServiceDay[];
  readonly outage: OutageView | null;
}

/** Máy và số người dùng trong một khoảng ngày; số nào cũng của ngày cao nhất, trừ khi nói khác. */
export interface MachinePeriod {
  readonly from: VnDate;
  readonly to: VnDate;
  /** Số ngày có số đo của máy. */
  readonly measuredDays: number;
  readonly users: number;
  readonly together: number;
  readonly cpuPercent: number | null;
  readonly cpuPeakAt: string | null;
  /** Trung vị của đỉnh từng ngày. */
  readonly cpuUsualPercent: number | null;
  readonly ramBytes: number | null;
  readonly appRamBytes: number | null;
  /** Ba số dưới là của lần đọc mới nhất trong khoảng. */
  readonly ramTotalBytes: number | null;
  readonly diskFreeBytes: number | null;
  readonly diskTotalBytes: number | null;
}

export interface SpeedOverview {
  readonly today: VnDate;
  readonly thresholds: SpeedThresholds;
  readonly app: { readonly over: boolean; readonly days: readonly AppSpeedDay[]; readonly routes: readonly SlowRoute[]; readonly moreRoutes: number };
  readonly queue: TranslateQueueNow & { readonly over: boolean; readonly days: readonly { readonly day: VnDate; readonly longestWaitMs: number | null; readonly over: boolean }[] };
  readonly services: readonly ServiceSpeed[];
  readonly machine: { readonly recent: MachinePeriod; readonly before: MachinePeriod | null };
}

export interface GetSpeedOverviewDeps {
  readonly speed: Pick<SpeedRepository, "hoursSince" | "daysSince" | "machineSince" | "firstMachineDay">;
  readonly usage: Pick<UsageRepository, "daysSince" | "peaksSince">;
  readonly thresholds: Pick<SpeedThresholdSetting, "read">;
  readonly queue: TranslateQueue;
  readonly outages: Pick<GetOngoingOutages, "execute">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sameSeries = (a: SpeedSeries, b: SpeedSeries): boolean => a.kind === b.kind && a.tool === b.tool && a.name === b.name;
const highest = (values: readonly number[]): number | null => (values.length === 0 ? null : Math.max(...values));

function groupBy<K, T>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group) group.push(row);
    else groups.set(keyOf(row), [row]);
  }
  return groups;
}

/**
 * Chỗ nào đang nghẽn (app, hệ ngoài, hàng đợi dịch) và máy nặng lên bao nhiêu (226, spec mục Luật). Nơi duy nhất ghép số đo với ngưỡng và sự cố: trang
 * Tốc độ và trang Cần xử lý (227) cùng đọc ở đây. Chỉ gọi khi không ở trong transaction nào.
 */
export class GetSpeedOverview {
  constructor(private readonly deps: GetSpeedOverviewDeps) {}

  execute(): SpeedOverview {
    const { speed, usage, thresholds: setting, queue, outages, unitOfWork, clock } = this.deps;
    const now = clock.now();
    const today = vnDateOf(now);
    const week = Array.from({ length: SPEED_WEEK_DAYS }, (_, i) => addVnDays(today, i + 1 - SPEED_WEEK_DAYS));
    const previousHour = hourOf(new Date(now.getTime() - 3_600_000));
    const oldest = addVnDays(today, -MACHINE_BEFORE_DAYS);
    const read = unitOfWork.run(() => ({
      thresholds: setting.read(),
      calls: speed.hoursSince(vnDayBounds(week[0]!).start.toISOString(), "external"),
      days: speed.daysSince(week[0]!),
      machine: speed.machineSince(oldest),
      firstMachineDay: speed.firstMachineDay(),
      uses: usage.daysSince(oldest),
      peaks: usage.peaksSince(oldest),
    }));
    const { thresholds } = read;
    return {
      today,
      thresholds,
      app: appOf(read.days, week, thresholds),
      queue: queueOf(queue.now(), read.days, week, thresholds),
      services: servicesOf(read.calls, outages.execute(), week, { previous: previousHour, current: hourOf(now) }, thresholds),
      machine: machineOf(read, today, oldest),
    };
  }
}

function appOf(rows: readonly SpeedDay[], week: readonly VnDate[], thresholds: SpeedThresholds): SpeedOverview["app"] {
  const requests = rows.filter((r) => r.kind === "request");
  const byDay = groupBy(requests, (r) => r.day);
  const stallOf = new Map(rows.filter((r) => sameSeries(r, APP_STALL)).map((r) => [r.day, r]));
  const days = week.map((day): AppSpeedDay => {
    const t = sumTotals(byDay.get(day) ?? []);
    const slow = slowCount(t, thresholds.slowMs);
    const stall = stallOf.get(day);
    return { day, requests: t.count, slow, percent: percentOf(slow, t.count), over: isSlowOver(t, thresholds), longestStallMs: stall?.maxMs ?? null, stalls: stall ? slowCount(stall, thresholds.slowMs) : 0 };
  });
  const routes = [...groupBy(requests, (r) => JSON.stringify([r.tool, r.name])).values()]
    .map((group): SlowRoute => {
      const t = sumTotals(group);
      const slow = slowCount(t, thresholds.slowMs);
      return { tool: group[0]!.tool, route: group[0]!.name, requests: t.count, slow, percent: percentOf(slow, t.count) ?? 0, over: isSlowOver(t, thresholds), averageMs: averageMsOf(t) ?? 0, longestMs: t.maxMs };
    })
    .filter((r) => r.slow > 0)
    .sort((a, b) => b.slow - a.slow || b.longestMs - a.longestMs || text(a.route, b.route));
  return { over: days.at(-1)!.over, days, routes: routes.slice(0, MAX_SLOW_ROUTES), moreRoutes: Math.max(0, routes.length - MAX_SLOW_ROUTES) };
}

function queueOf(now: TranslateQueueNow, rows: readonly SpeedDay[], week: readonly VnDate[], thresholds: SpeedThresholds): SpeedOverview["queue"] {
  const waits = new Map(rows.filter((r) => sameSeries(r, TRANSLATE_WAIT)).map((r) => [r.day, r.maxMs]));
  const today = week.at(-1)!;
  // Số đo trễ tới một nhịp: job đang chờ lúc này phải có trong số của hôm nay.
  if (now.longestWaitMs !== null) waits.set(today, Math.max(now.longestWaitMs, waits.get(today) ?? 0));
  const days = week.map((day) => ({ day, longestWaitMs: waits.get(day) ?? null, over: isWaitOver(waits.get(day) ?? null, thresholds) }));
  return { ...now, over: isWaitOver(now.longestWaitMs, thresholds), days };
}

function servicesOf(rows: readonly SpeedHour[], outages: readonly OutageView[], week: readonly VnDate[], hours: { readonly previous: string; readonly current: string }, thresholds: SpeedThresholds): ServiceSpeed[] {
  const byService = groupBy(rows, (r) => r.name as ExternalService);
  const names = new Set([...byService.keys(), ...outages.map((o) => o.service)]);
  return [...names]
    .map((service): ServiceSpeed => {
      const byHour = [...groupBy(byService.get(service) ?? [], (r) => r.hour)].map(([hour, group]) => ({ from: hour, totals: sumTotals(group) }));
      const at = (hour: string) => byHour.find((h) => h.from === hour) ?? { from: hour, totals: sumTotals([]) };
      const now = windowNow(at(hours.previous), at(hours.current), thresholds);
      const from = now.from ?? hours.previous;
      const byDay = groupBy(byHour, (h) => dayOfHour(h.from));
      const days = week.map((day): ServiceDay => {
        const inDay = byDay.get(day) ?? [];
        const t = sumTotals(inDay.map((h) => h.totals));
        // Hôm nay xét thêm khoảng "lúc này", để biểu đồ không nói khác tình trạng.
        const worst = worstWindow(day === week.at(-1) && dayOfHour(from) === day ? [...inDay, now] : inDay, t);
        return {
          day, calls: t.count, failed: t.failed, limited: t.limited, averageMs: averageMsOf(t),
          percent: worst ? percentOf(worst.totals.failed, worst.totals.count) : t.count === 0 ? null : 0,
          worstHour: worst?.from ?? null,
          over: worst !== null && isFailedOver(worst.totals, thresholds),
        };
      });
      const over = isFailedOver(now.totals, thresholds);
      const outage = outages.find((o) => o.service === service) ?? null;
      const { count: calls, failed, limited, maxMs } = now.totals;
      return { service, attention: over || outage !== null, over, now: { from, calls, failed, limited, percent: percentOf(failed, calls), averageMs: averageMsOf(now.totals), longestMs: calls === 0 ? null : maxMs }, days, outage };
    })
    .sort((a, b) => Number(b.attention) - Number(a.attention) || Number(b.over) - Number(a.over) || (b.now.percent ?? 0) - (a.now.percent ?? 0) || text(a.service, b.service));
}

interface MachineRead {
  readonly machine: readonly MachineDay[];
  readonly firstMachineDay: VnDate | null;
  readonly uses: readonly UsageDay[];
  readonly peaks: readonly UsagePeak[];
}

function machineOf(read: MachineRead, today: VnDate, oldest: VnDate): SpeedOverview["machine"] {
  const recent = periodOf(read, addVnDays(today, 1 - SPEED_WEEK_DAYS), today);
  if (read.firstMachineDay === null) return { recent, before: null };
  const from = read.firstMachineDay > oldest ? read.firstMachineDay : oldest;
  const to = addVnDays(from, SPEED_WEEK_DAYS - 1);
  return { recent, before: to >= recent.from ? null : periodOf(read, from, to) };
}

function periodOf(read: MachineRead, from: VnDate, to: VnDate): MachinePeriod {
  const within = (r: { readonly day: VnDate }): boolean => r.day >= from && r.day <= to;
  const days = read.machine.filter(within);
  const users = [...groupBy(read.uses.filter(within), (u) => u.day).values()].map((rows) => new Set(rows.map((r) => r.userId)).size);
  const cpu = days.flatMap((d) => (d.cpuPeakPercent === null ? [] : [d.cpuPeakPercent]));
  const cpuPercent = highest(cpu);
  return {
    from, to,
    measuredDays: days.length,
    users: highest(users) ?? 0,
    together: highest(read.peaks.filter(within).map((p) => p.users)) ?? 0,
    cpuPercent,
    cpuPeakAt: days.find((d) => d.cpuPeakPercent === cpuPercent)?.cpuPeakAt ?? null,
    cpuUsualPercent: medianOf(cpu),
    ramBytes: highest(days.map((d) => d.ramPeakBytes)),
    appRamBytes: highest(days.map((d) => d.appRamPeakBytes)),
    ramTotalBytes: days[0]?.ramTotalBytes ?? null,
    diskFreeBytes: days.find((d) => d.diskFreeBytes !== null)?.diskFreeBytes ?? null,
    diskTotalBytes: days.find((d) => d.diskTotalBytes !== null)?.diskTotalBytes ?? null,
  };
}
