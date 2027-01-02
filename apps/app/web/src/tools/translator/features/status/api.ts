import type { BoardScanDto } from "../../shared/board-scan.ts";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `GET /api/status` (khớp `StatusView` phía server; web không import server). */
export type GitHubCheckDto = { readonly status: "ok"; readonly login: string } | { readonly status: "fail"; readonly reason: string };

export type ClaudeCliCheckDto =
  | { readonly status: "ok"; readonly version: string | null }
  | { readonly status: "config_problem"; readonly code: string; readonly field?: string }
  | { readonly status: "not_runnable"; readonly reason: string };

/** Cách gọi model khi dịch (071, 072). */
export type AiProviderDto = "claude-cli" | "anthropic-api";

/** Kết quả gọi thử LiteLLM (`GET /v1/models`) của lần kiểm cuối (072, D-1). Chỉ mã: không model, URL, dấu vân, token. */
export type AiApiCheckDto =
  | { readonly status: "ok"; readonly modelListed: boolean }
  | { readonly status: "not_configured"; readonly reason: string }
  | { readonly status: "fail"; readonly result: "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error"; readonly httpStatus: number }
  | { readonly status: "fail"; readonly result: "bad_response" }
  | { readonly status: "fail"; readonly result: "unreachable"; readonly network: string };

export interface EnvironmentDto {
  readonly state: "never" | "checking" | "done";
  readonly checkedAt: string | null;
  readonly ghHost: string;
  readonly github: GitHubCheckDto | null;
  readonly claudeCli: ClaudeCliCheckDto | null;
  readonly claudeCliConfigPath: string;
  /** (072) Provider hiện tại (đọc mỗi request). */
  readonly aiProvider: AiProviderDto;
  /** (072) Kết quả API của lần kiểm cuối nếu lần đó kiểm `anthropic-api`, ngược lại null. */
  readonly aiApi: AiApiCheckDto | null;
  /** (072) Provider của lần kiểm cuối; null = chưa kiểm. */
  readonly aiCheckedProvider: AiProviderDto | null;
}

export type PollStatusDto = "BASELINE" | "OK" | "PARTIAL" | "FAIL";

export interface PollProjectDto {
  readonly seq: number;
  /** `ProjectV2.title`; null = chưa lấy được. */
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  /** (018) Trạng thái quét; vắng ở server cũ. */
  readonly scan?: BoardScanDto;
  readonly last: { readonly finishedAt: string; readonly status: PollStatusDto; readonly reason?: string } | null;
}

export interface StatusDto {
  readonly environment: EnvironmentDto;
  readonly poll: {
    readonly intervalMin: number;
    readonly last: { readonly finishedAt: string; readonly status: PollStatusDto; readonly reason?: string } | null;
    readonly lastSuccessAt: string | null;
    readonly overdue: boolean;
    /** Có project đã cấu hình (022); false → khối Poll hiện `idle`. */
    readonly configured: boolean;
    /** Project đang theo dõi theo `seq` (013a). */
    readonly projects: readonly PollProjectDto[];
  };
  readonly queue: {
    readonly queued: number;
    readonly running: number;
    readonly failed: number;
    readonly failedByReason: Readonly<Record<string, number>>;
  };
  /** "Lần gọi model cuối"; `provider` null với bản ghi trước 072. */
  readonly lastEngineRun: { readonly at: string; readonly outcome: string; readonly provider: AiProviderDto | null } | null;
  readonly problems: readonly string[];
  readonly logFile: string | null;
  /** Phiên bản đã cài (020a): `dev` = chạy từ mã nguồn, `unknown` = thông tin hỏng. */
  readonly build: { readonly version: string; readonly commit: string | null };
  /** Luồng đẩy (052): số kết nối đẩy đang mở và request/giây (cửa sổ 60 giây). */
  readonly push: { readonly connections: number; readonly requestsPerSecond: number };
  /** (156) Lần sao lưu định kỳ gần nhất lỗi; null = không lỗi. */
  readonly backup: { readonly reason: string; readonly lastGoodAt: string | null; readonly folder: string | null } | null;
}

export interface StatusSummaryDto {
  readonly problems: readonly string[];
}

export const statusQueryKey = ["translator", "status"] as const;
export const statusSummaryQueryKey = ["translator", "status-summary"] as const;

export const fetchStatus = (signal?: AbortSignal): Promise<FetchResult<StatusDto>> => getJson("/api/status", signal, (j) => j as StatusDto);

export const fetchStatusSummary = (signal?: AbortSignal): Promise<FetchResult<StatusSummaryDto>> =>
  getJson("/api/status/summary", signal, (j) => j as StatusSummaryDto);

/** `POST /api/status/checks`: chờ lần kiểm xong. Ném lỗi khi mạng hỏng hoặc status không phải 2xx. */
export async function postRecheck(): Promise<EnvironmentDto> {
  const res = await fetch("/api/status/checks", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}",
  });
  if (!res.ok) throw new Error(`status checks ${res.status}`);
  return (await res.json()) as EnvironmentDto;
}
