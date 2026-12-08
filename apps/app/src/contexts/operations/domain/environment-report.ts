import type { CliConfigField, CliConfigProblemCode } from "@app/core-translate";
import type { GitHubFailureReason } from "../../../tools/translator/shared/ports/github-gateway.port.ts";

/** Kết quả kiểm truy cập GitHub (`GitHubGateway.checkAccess`). */
export type GitHubCheck = { readonly status: "ok"; readonly login: string } | { readonly status: "fail"; readonly reason: GitHubFailureReason };

/** Kết quả kiểm Claude CLI: cấu hình + `--version`, không gọi model (ADR-0019). */
export type ClaudeCliCheck =
  | { readonly status: "ok"; readonly version: string | null }
  | { readonly status: "config_problem"; readonly code: CliConfigProblemCode; readonly field?: CliConfigField }
  | { readonly status: "not_runnable"; readonly reason: "not_found" | "timeout" | "process_failed" };

export interface EnvironmentReport {
  /** ISO UTC, giờ `Clock` lúc kiểm xong. */
  readonly checkedAt: string;
  readonly github: GitHubCheck;
  readonly claudeCli: ClaudeCliCheck;
}

export interface EnvironmentState {
  readonly state: "never" | "checking" | "done";
  /** Kết quả lần kiểm xong gần nhất; "checking" vẫn giữ kết quả lần trước. */
  readonly last: EnvironmentReport | null;
}
