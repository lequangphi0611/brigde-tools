/** DTO khai báo lại từ `/api/admin/attention` (227; web không import server). Giờ là ISO UTC, dung lượng là byte. */
import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";
import type { AffectedPersonDto, ErrorKind, OutageDto, Service } from "../errors/api.ts";
import type { SlowRouteDto } from "../speed/api.ts";

export type AttentionLevel = "now" | "look" | "info";

interface Base<K extends string> {
  /** Ổn định giữa hai lần tải. */
  readonly id: string;
  readonly kind: K;
  readonly level: AttentionLevel;
}

export interface ServiceItemDto extends Base<"service"> {
  readonly service: Service;
  readonly over: boolean;
  readonly failedPercent: number;
  readonly now: { readonly from: string; readonly calls: number; readonly failed: number; readonly limited: number; readonly percent: number | null };
  readonly outage: OutageDto | null;
}
export interface DiskItemDto extends Base<"disk"> {
  readonly freeBytes: number;
  readonly totalBytes: number | null;
  readonly limitBytes: number;
}
export interface BackupItemDto extends Base<"backup"> {
  readonly reason: string;
  readonly lastGoodAt: string | null;
}
export interface StuckItemDto extends Base<"stuck"> {
  readonly tool: string;
  readonly code: string;
  readonly people: readonly { readonly person: AffectedPersonDto; readonly count: number; readonly firstAt: string; readonly lastAt: string; readonly toldAt?: string | null }[];
  readonly others: readonly AffectedPersonDto[];
}
export interface QueueItemDto extends Base<"queue"> {
  readonly over: boolean;
  readonly paused: boolean;
  readonly waiting: number;
  readonly longestWaitMs: number | null;
  readonly waitMinutes: number;
  readonly failed: number;
  readonly later: number;
}
export interface AppSlowItemDto extends Base<"app_slow"> {
  readonly over: boolean;
  readonly percent: number | null;
  readonly slowMs: number;
  readonly slowPercent: number;
  readonly routes: readonly SlowRouteDto[];
}
export interface AppErrorRowDto {
  readonly tool: string;
  readonly kind: ErrorKind;
  readonly code: string;
  readonly source: string;
  readonly count: number;
  readonly lastAt: string;
}
export interface AppErrorItemDto extends Base<"app_error"> {
  readonly count: number;
  readonly people: readonly AffectedPersonDto[];
  readonly errors: readonly AppErrorRowDto[];
}
export interface NotStartedItemDto extends Base<"not_started"> {
  readonly startDays: number;
  readonly people: readonly AffectedPersonDto[];
}
export interface IdleItemDto extends Base<"idle"> {
  readonly idleDays: number;
  readonly people: readonly { readonly person: AffectedPersonDto; readonly lastUsedDaysAgo: number | null }[];
}
/** Board không ai mở (228). */
export interface IdleBoardItemDto extends Base<"idle_board"> {
  readonly idleAfterDays: number;
  readonly boards: readonly { readonly seq: number; readonly title: string | null; readonly owner: string; readonly number: number; readonly lastOpenedOn: string | null; readonly idleDays: number }[];
}
export type AttentionItemDto = ServiceItemDto | DiskItemDto | BackupItemDto | StuckItemDto | QueueItemDto | AppSlowItemDto | AppErrorItemDto | NotStartedItemDto | IdleItemDto | IdleBoardItemDto;

export interface AttentionDto {
  /** `YYYY-MM-DD`. */
  readonly today: string;
  readonly checkedAt: string;
  readonly count: number;
  readonly severe: number;
  readonly items: readonly AttentionItemDto[];
}

export const attentionQueryKey = ["admin", "attention"] as const;

export const fetchAttention = (signal: AbortSignal): Promise<FetchResult<AttentionDto>> =>
  getJson("/api/admin/attention", signal, (json) => {
    const data = json as AttentionDto;
    if (!Array.isArray(data.items) || typeof data.checkedAt !== "string" || typeof data.count !== "number" || typeof data.severe !== "number") throw new Error("attention: sai dạng");
    return data;
  });
