import { getJson, type FetchResult } from "../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/admin/errors` (225; web không import server). Giờ là ISO UTC. */
export type Service = "github" | "jira" | "slack" | "ai";
export type ErrorSource = Service | "input" | "app";
export type ErrorKind = "input" | "external" | "system" | "web";

export interface AffectedPersonDto {
  readonly userId: number;
  readonly username: string;
  readonly locked: boolean;
  /** Giờ của tin gần nhất đã báo/hỏi người này (234). Vắng như `null`: chưa. */
  readonly toldAt?: string | null;
}

/** Một lần báo (234). */
export interface ToldDto {
  readonly messageId: number;
  readonly sentAt: string;
  readonly sentBy: string | null;
  readonly recipients: number;
}

export interface OutageDto {
  readonly service: Service;
  readonly from: string;
  readonly to: string;
  readonly ongoing: boolean;
  readonly failures: number;
  readonly unattributed: number;
  readonly codes: readonly { readonly code: string; readonly count: number }[];
  readonly people: readonly AffectedPersonDto[];
  readonly directPeople: number;
  /** Mới nhất trước (234). */
  readonly told?: readonly ToldDto[];
}

export interface RepeatedErrorDto {
  readonly person: AffectedPersonDto;
  readonly tool: string;
  readonly kind: ErrorKind;
  readonly code: string;
  readonly count: number;
  readonly firstAt: string;
  readonly lastAt: string;
  readonly duringOutage: number;
  readonly outage: Service | null;
  readonly othersToday: number;
  readonly toldAt?: string | null;
}

export interface ErrorGroupDto {
  readonly tool: string;
  readonly kind: ErrorKind;
  readonly code: string;
  readonly source: string;
  readonly count: number;
  readonly people: readonly AffectedPersonDto[];
  readonly times: readonly string[];
  readonly lastAt: string;
}

export interface SourceErrorsDto {
  readonly source: ErrorSource;
  readonly today: number;
  readonly week: number;
  readonly people: readonly AffectedPersonDto[];
  readonly unattributed: number;
  readonly errors: readonly ErrorGroupDto[];
  readonly moreErrors: number;
}

export interface HourRowDto {
  readonly day: string;
  readonly counts: readonly number[];
}

export interface ErrorOverviewDto {
  readonly today: string;
  readonly total: number;
  readonly weekTotal: number;
  readonly repeated: readonly RepeatedErrorDto[];
  readonly sources: readonly SourceErrorsDto[];
  readonly outages: readonly OutageDto[];
  readonly hours: readonly HourRowDto[];
  readonly incomplete: boolean;
}

export interface PersonErrorDto {
  readonly tool: string;
  readonly kind: ErrorKind;
  readonly code: string;
  readonly source: string;
  readonly firstAt: string;
  readonly lastAt: string;
  readonly count: number;
  readonly outage: Service | null;
}

export interface PersonErrorsDto {
  readonly today: string;
  readonly person: AffectedPersonDto;
  readonly total: number;
  readonly duringOutage: number;
  readonly errors: readonly PersonErrorDto[];
  readonly outages: readonly OutageDto[];
  /** Tin hôm nay hỏi người này về một lỗi, mới nhất trước (234). */
  readonly told?: readonly (ToldDto & { readonly tool: string; readonly code: string })[];
}

export const errorsQueryKey = ["admin", "errors"] as const;
export const personErrorsQueryKey = (userId: string) => ["admin", "errors", "person", userId] as const;

export const fetchErrors = (signal: AbortSignal): Promise<FetchResult<ErrorOverviewDto>> =>
  getJson("/api/admin/errors", signal, (json) => {
    const data = json as ErrorOverviewDto;
    if (!Array.isArray(data.sources) || !Array.isArray(data.repeated) || !Array.isArray(data.hours)) throw new Error("errors: sai dạng");
    return data;
  });

export const fetchPersonErrors = (userId: string, signal: AbortSignal): Promise<FetchResult<PersonErrorsDto>> =>
  getJson(`/api/admin/errors/people/${encodeURIComponent(userId)}`, signal, (json) => {
    const data = json as PersonErrorsDto;
    if (!Array.isArray(data.errors) || !Array.isArray(data.outages) || typeof data.person?.username !== "string") throw new Error("person errors: sai dạng");
    return data;
  });
