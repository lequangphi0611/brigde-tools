import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";
import type { OutageDto, Service } from "../errors/api.ts";

/** DTO khai báo lại từ `/api/admin/speed` (226; web không import server). Giờ là ISO UTC, dung lượng là byte, tỷ lệ là phần trăm. */
export interface SpeedThresholds {
  readonly slowMs: number;
  readonly slowPercent: number;
  readonly failedPercent: number;
  readonly waitMinutes: number;
}

export interface AppDayDto {
  readonly day: string;
  readonly requests: number;
  readonly slow: number;
  readonly percent: number | null;
  readonly over: boolean;
  readonly longestStallMs: number | null;
  readonly stalls: number;
}

export interface SlowRouteDto {
  readonly tool: string;
  readonly route: string;
  readonly requests: number;
  readonly slow: number;
  readonly percent: number;
  readonly over: boolean;
  readonly averageMs: number;
  readonly longestMs: number;
}

export interface QueueDayDto {
  readonly day: string;
  readonly longestWaitMs: number | null;
  readonly over: boolean;
}

export interface QueueDto {
  readonly over: boolean;
  readonly paused: boolean;
  readonly waiting: number;
  readonly later: number;
  readonly failed: number;
  readonly failedOwnKey: number;
  readonly longestWaitMs: number | null;
  readonly days: readonly QueueDayDto[];
  /** Trong `waiting`, số job của board không ai mở (228); server cũ không có trường này. */
  readonly idleBoards?: readonly { readonly seq: number; readonly title: string | null; readonly idleDays: number; readonly waiting: number }[];
}

export interface ServiceDayDto {
  readonly day: string;
  readonly calls: number;
  readonly failed: number;
  readonly limited: number;
  readonly averageMs: number | null;
  readonly percent: number | null;
  readonly worstHour: string | null;
  readonly over: boolean;
}

export interface ServiceDto {
  readonly service: Service;
  readonly attention: boolean;
  readonly over: boolean;
  readonly now: { readonly from: string; readonly calls: number; readonly failed: number; readonly limited: number; readonly percent: number | null; readonly averageMs: number | null; readonly longestMs: number | null };
  readonly days: readonly ServiceDayDto[];
  readonly outage: OutageDto | null;
}

export interface MachinePeriodDto {
  readonly from: string;
  readonly to: string;
  readonly measuredDays: number;
  readonly users: number;
  readonly together: number;
  readonly cpuPercent: number | null;
  readonly cpuPeakAt: string | null;
  readonly cpuUsualPercent: number | null;
  readonly ramBytes: number | null;
  readonly appRamBytes: number | null;
  readonly ramTotalBytes: number | null;
  readonly diskFreeBytes: number | null;
  readonly diskTotalBytes: number | null;
}

export interface SpeedOverviewDto {
  /** `YYYY-MM-DD`. */
  readonly today: string;
  readonly thresholds: SpeedThresholds;
  /** `days`: 7 phần tử, hôm nay ở cuối (cả ở `queue` và `services`). */
  readonly app: { readonly over: boolean; readonly days: readonly AppDayDto[]; readonly routes: readonly SlowRouteDto[]; readonly moreRoutes: number };
  readonly queue: QueueDto;
  readonly services: readonly ServiceDto[];
  readonly machine: { readonly recent: MachinePeriodDto; readonly before: MachinePeriodDto | null };
}

export const speedQueryKey = ["admin", "speed"] as const;

export const fetchSpeed = (signal: AbortSignal): Promise<FetchResult<SpeedOverviewDto>> =>
  getJson("/api/admin/speed", signal, (json) => {
    const data = json as SpeedOverviewDto;
    if (!Array.isArray(data.services) || !Array.isArray(data.app?.days) || !Array.isArray(data.queue?.days) || typeof data.machine?.recent !== "object" || typeof data.thresholds?.slowMs !== "number") {
      throw new Error("speed: sai dạng");
    }
    return data;
  });

/** Ném khi chưa lưu được, vì bất cứ lý do gì. */
export async function putSpeedThresholds(thresholds: SpeedThresholds, signal: AbortSignal): Promise<void> {
  const res = await fetch("/api/admin/speed/thresholds", { method: "PUT", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(thresholds), signal });
  if (!res.ok) throw new Error(`speed thresholds ${res.status}`);
}
