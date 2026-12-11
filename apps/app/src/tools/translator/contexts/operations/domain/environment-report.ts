import type { CliConfigField, CliConfigProblemCode } from "@app/core-translate";
import type { GitHubFailureReason } from "../../../shared/ports/github-gateway.port.ts";

/** Kết quả kiểm truy cập GitHub (`GitHubGateway.checkAccess`). */
export type GitHubCheck = { readonly status: "ok"; readonly login: string } | { readonly status: "fail"; readonly reason: GitHubFailureReason };

/** Kết quả kiểm Claude CLI: cấu hình + `--version`, không gọi model (ADR-0019). */
export type ClaudeCliCheck =
  | { readonly status: "ok"; readonly version: string | null }
  | { readonly status: "config_problem"; readonly code: CliConfigProblemCode; readonly field?: CliConfigField }
  | { readonly status: "not_runnable"; readonly reason: "not_found" | "timeout" | "process_failed" };

/**
 * Cách gọi model khi dịch (072, D-1). Khai lại trong Operations (không import Kho bí mật AI hay Translation); cùng giá trị với
 * `AiProviderId` (Kho bí mật AI) và `TranslationProviderId` (Translation).
 */
export type AiProviderName = "claude-cli" | "anthropic-api";

/** Lý do API (LiteLLM) chưa dùng được vì credential của app (cùng tập với `CredentialUnavailable` của Kho bí mật AI). */
export type AiApiNotConfiguredReason = "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry";

/** Gateway trả HTTP lỗi (cùng tập với `AiConnectionHttpFailure` của 068). */
export type AiApiHttpFailure = "key_rejected" | "access_denied" | "not_found" | "rate_limited" | "gateway_error";

/** Không có HTTP response (cùng tập với `NetworkFailureKind` của AI core, 064). */
export type AiApiNetworkFailure = "tls_untrusted" | "tls_hostname" | "tls_expired" | "dns" | "refused" | "reset" | "timeout" | "network";

/**
 * Kết quả gọi thử LiteLLM (`GET /v1/models`, không tốn token) bằng credential đã lưu (072, D-1). CHỈ mã: không model, id model,
 * số model, URL, dấu vân, token hay `cause` (067 AC-18).
 */
export type AiApiCheck =
  | { readonly status: "ok"; readonly modelListed: boolean }
  | { readonly status: "not_configured"; readonly reason: AiApiNotConfiguredReason }
  | { readonly status: "fail"; readonly result: AiApiHttpFailure; readonly httpStatus: number }
  | { readonly status: "fail"; readonly result: "bad_response" }
  | { readonly status: "fail"; readonly result: "unreachable"; readonly network: AiApiNetworkFailure };

/** Kết quả kiểm provider AI (072, D-1): `claude-cli` không gọi mạng (phần Claude CLI là `ClaudeCliCheck`); `anthropic-api` kèm `api`. */
export type AiProviderCheck = { readonly provider: "claude-cli" } | { readonly provider: "anthropic-api"; readonly api: AiApiCheck };

export interface EnvironmentReport {
  /** ISO UTC, giờ `Clock` lúc kiểm xong. */
  readonly checkedAt: string;
  readonly github: GitHubCheck;
  readonly claudeCli: ClaudeCliCheck;
  /** (072) Provider AI **lúc kiểm** và, khi `anthropic-api`, kết quả gọi thử LiteLLM. */
  readonly ai: AiProviderCheck;
}

export interface EnvironmentState {
  readonly state: "never" | "checking" | "done";
  /** Kết quả lần kiểm xong gần nhất; "checking" vẫn giữ kết quả lần trước. */
  readonly last: EnvironmentReport | null;
}
