/** Dữ liệu dựng cho test của trang Tốc độ: một ngày nhẹ, ghi đè phần cần. */
import type { OutageDto } from "../errors/api.ts";
import type { AppDayDto, MachinePeriodDto, QueueDayDto, QueueDto, ServiceDayDto, ServiceDto, SlowRouteDto, SpeedOverviewDto } from "./api.ts";

export const TODAY = "2026-12-30";
/** Hôm nay ở cuối. */
export const WEEK = ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", TODAY] as const;
export const GB = 1024 ** 3;
/** `time` giờ VN của ngày `day`. */
export const at = (time: string, day: string = TODAY): string => new Date(Date.parse(`${day}T${time}:00+07:00`)).toISOString();

/** 7 ngày; `patch` ghi đè theo chỉ số (6 là hôm nay). */
const week = <T>(base: (day: string) => T, patch: Readonly<Record<number, Partial<T>>> = {}): T[] => WEEK.map((day, i) => ({ ...base(day), ...patch[i] }));

export const appDays = (patch?: Readonly<Record<number, Partial<AppDayDto>>>) =>
  week<AppDayDto>((day) => ({ day, requests: 1_000, slow: 12, percent: 1.2, over: false, longestStallMs: null, stalls: 0 }), patch);
export const queueDays = (patch?: Readonly<Record<number, Partial<QueueDayDto>>>) => week<QueueDayDto>((day) => ({ day, longestWaitMs: null, over: false }), patch);
export const serviceDays = (patch?: Readonly<Record<number, Partial<ServiceDayDto>>>) =>
  week<ServiceDayDto>((day) => ({ day, calls: 0, failed: 0, limited: 0, averageMs: null, percent: null, worstHour: null, over: false }), patch);

export const queue = (patch: Partial<QueueDto> = {}): QueueDto => ({ over: false, paused: false, waiting: 0, later: 0, failed: 0, failedOwnKey: 0, longestWaitMs: null, days: queueDays(), ...patch });

export const service = (patch: Partial<ServiceDto> = {}, now: Partial<ServiceDto["now"]> = {}): ServiceDto => ({
  service: "jira",
  attention: patch.over === true || (patch.outage ?? null) !== null,
  over: false,
  now: { from: at("16:00"), calls: 100, failed: 0, limited: 0, percent: 0, averageMs: 300, longestMs: 400, ...now },
  days: serviceDays(),
  outage: null,
  ...patch,
});

export const person = (username: string, userId: number, locked = false) => ({ userId, username, locked });
export const outage = (patch: Partial<OutageDto> = {}): OutageDto => ({
  service: "jira",
  from: at("16:20"),
  to: at("17:11"),
  ongoing: true,
  failures: 3,
  unattributed: 0,
  codes: [{ code: "jira_failed:timeout", count: 3 }],
  people: [person("an", 1), person("binh", 2)],
  directPeople: 2,
  ...patch,
});

export const route = (patch: Partial<SlowRouteDto> = {}): SlowRouteDto => ({ tool: "worklog-assistant", route: "GET /api/worklog/month/:month", requests: 380, slow: 42, percent: 11.1, over: true, averageMs: 1_400, longestMs: 8_200, ...patch });

export const period = (patch: Partial<MachinePeriodDto> = {}): MachinePeriodDto => ({
  from: "2026-12-24",
  to: TODAY,
  measuredDays: 7,
  users: 20,
  together: 5,
  cpuPercent: 34,
  cpuPeakAt: at("16:35", "2026-12-28"),
  cpuUsualPercent: 21,
  ramBytes: 7.3 * GB,
  appRamBytes: 0.5 * GB,
  ramTotalBytes: 16 * GB,
  diskFreeBytes: 120 * GB,
  diskTotalBytes: 256 * GB,
  ...patch,
});
export const earlier = (patch: Partial<MachinePeriodDto> = {}): MachinePeriodDto => period({ from: "2026-11-24", to: "2026-11-30", ...patch });
export const unread = (patch: Partial<MachinePeriodDto> = {}): MachinePeriodDto =>
  period({ measuredDays: 0, cpuPercent: null, cpuPeakAt: null, cpuUsualPercent: null, ramBytes: null, appRamBytes: null, ramTotalBytes: null, diskFreeBytes: null, diskTotalBytes: null, ...patch });

export const overview = (patch: Partial<SpeedOverviewDto> = {}): SpeedOverviewDto => ({
  today: TODAY,
  thresholds: { slowMs: 2_000, slowPercent: 5, failedPercent: 5, waitMinutes: 15 },
  app: { over: false, days: appDays(), routes: [], moreRoutes: 0 },
  queue: queue(),
  services: [],
  machine: { recent: period(), before: earlier() },
  ...patch,
});
