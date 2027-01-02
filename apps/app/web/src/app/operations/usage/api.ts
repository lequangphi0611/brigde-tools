import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/admin/usage` (224; web không import server). "Cách đây N ngày": 0 là hôm nay, theo ngày VN. */
export type UsageGroup = "active" | "idle" | "not_started" | "undecided";
export type ToolState = "active" | "idle" | "not_started" | "new" | "unknown" | "unused";

export interface Thresholds {
  readonly startDays: number;
  readonly idleDays: number;
}

export interface ToolTotalsDto {
  readonly tool: string;
  readonly adminOnly: boolean;
  readonly granted: number;
  readonly active: number;
  readonly regular: number;
}

export interface ToolUseDto {
  readonly tool: string;
  readonly state: ToolState;
  readonly lastUsedDaysAgo: number | null;
  readonly grantedDaysAgo: number | null;
  /** 30 ngày, hôm nay ở cuối. */
  readonly uses: readonly number[];
}

export interface PersonDto {
  readonly userId: number;
  readonly username: string;
  readonly isAdmin: boolean;
  readonly group: UsageGroup;
  readonly lastUsedDaysAgo: number | null;
  readonly tools: readonly ToolUseDto[];
}

export interface UsageOverviewDto {
  /** `YYYY-MM-DD`. */
  readonly today: string;
  readonly countedSince: string | null;
  readonly thresholds: Thresholds;
  readonly regularDays: number;
  readonly tools: readonly ToolTotalsDto[];
  readonly people: readonly PersonDto[];
}

export const usageQueryKey = ["admin", "usage"] as const;

export const fetchUsage = (signal: AbortSignal): Promise<FetchResult<UsageOverviewDto>> =>
  getJson("/api/admin/usage", signal, (json) => {
    const data = json as UsageOverviewDto;
    if (!Array.isArray(data.tools) || !Array.isArray(data.people) || typeof data.thresholds?.idleDays !== "number") throw new Error("usage: sai dạng");
    return data;
  });

/** Ném khi chưa lưu được, vì bất cứ lý do gì. */
export async function putThresholds(thresholds: Thresholds, signal: AbortSignal): Promise<void> {
  const res = await fetch("/api/admin/usage/thresholds", { method: "PUT", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(thresholds), signal });
  if (!res.ok) throw new Error(`usage thresholds ${res.status}`);
}
