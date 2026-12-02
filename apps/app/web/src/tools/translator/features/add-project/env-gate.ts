import type { EnvironmentDto } from "../status/index.ts";

export type EnvRowState = "never" | "checking" | "ok" | "fail";

export interface EnvGate {
  readonly github: EnvRowState;
  readonly claude: EnvRowState;
  /** Đang kiểm (server báo `checking` hoặc vừa bấm "Kiểm lại"). */
  readonly busy: boolean;
  /** `gh` OK bắt buộc; Claude CLI lỗi chỉ cảnh báo (lấy mốc và quét không cần Claude). */
  readonly canContinue: boolean;
  readonly claudeWarning: boolean;
}

/** Quyết định của bước Môi trường (thuần). `pending` = yêu cầu kiểm lại đang bay. */
export function envGate(env: EnvironmentDto | null, pending: boolean): EnvGate {
  if (env === null) return { github: "never", claude: "never", busy: pending, canContinue: false, claudeWarning: false };
  const busy = pending || env.state === "checking";
  const row = (check: { readonly status: string } | null): EnvRowState => (busy ? "checking" : check === null ? "never" : check.status === "ok" ? "ok" : "fail");
  const github = row(env.github);
  const claude = row(env.claudeCli);
  return { github, claude, busy, canContinue: github === "ok", claudeWarning: claude === "fail" };
}

/** Vào bước khi chưa từng kiểm → tự kiểm một lần. */
export const shouldAutoCheck = (env: EnvironmentDto | null): boolean => env !== null && env.state === "never";
