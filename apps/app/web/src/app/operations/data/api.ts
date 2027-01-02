/** DTO khai báo lại từ `/api/admin/data` (228, 018; web không import server). Ngày là `YYYY-MM-DD` giờ VN, dung lượng là byte. */
import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

export type DataKind = "issue_content" | "issue_translation" | "translation_cache" | "issue_list" | "personal" | "metrics" | "other" | "free";

export interface KindSizeDto {
  readonly kind: DataKind;
  readonly bytes: number;
}

interface BoardDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  /** `false`: board khai trong file cấu hình, không gỡ được từ app. */
  readonly removable: boolean;
  /** Chỉ tính issue không nằm trên board nào khác đang theo dõi. */
  readonly issues: number;
  readonly bytes: number;
  readonly translations: number;
  readonly members: readonly string[];
}

export interface IdleBoardDto extends BoardDto {
  readonly lastOpenedOn: string | null;
  readonly idleDays: number;
}

/** Board admin đang tạm dừng quét, hoặc chờ quét bù (018). */
export interface PausedBoardDto extends BoardDto {
  readonly scan: { readonly state: "on" | "paused" | "catching_up"; readonly pausedAt: string | null; readonly pausedBy: string | null };
}

export interface DataOverviewDto {
  readonly today: string;
  readonly totalBytes: number;
  /** `null`: máy chạy app không đo được từng loại. */
  readonly kinds: readonly KindSizeDto[] | null;
  readonly growth: { readonly from: string; readonly to: string; readonly bytes: number; readonly perMonthBytes: number } | null;
  readonly disk: { readonly freeBytes: number; readonly totalBytes: number | null } | null;
  readonly backups: { readonly files: number; readonly bytes: number } | null;
  readonly monthsLeft: number | null;
  readonly tight: boolean;
  readonly boards: {
    readonly countedSince: string | null;
    readonly idleAfterDays: number;
    readonly idle: readonly IdleBoardDto[];
    readonly paused: readonly PausedBoardDto[];
  };
}

export const dataQueryKey = ["admin", "data"] as const;

export const fetchData = (signal: AbortSignal): Promise<FetchResult<DataOverviewDto>> =>
  getJson("/api/admin/data", signal, (json) => {
    const data = json as DataOverviewDto;
    if (typeof data.totalBytes !== "number" || !Array.isArray(data.boards?.idle) || (data.kinds !== null && !Array.isArray(data.kinds))) throw new Error("data: sai dạng");
    return data;
  });
