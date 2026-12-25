export type DeployPrefix = "deploy" | "rollback" | "restore" | "pack";
export type DeployLevel = "INFO" | "STEP" | "WARN" | "OK" | "FAIL" | "CANCEL";
export type DeployDetailKey = "dir" | "log" | "backup" | "zip" | "url" | "logs_old" | "file";

/**
 * Dòng `[deploy] <LEVEL> <phần…>` / `[rollback] …` (020b) / `[restore] …` (180) / `[pack] …` (183). Phần rỗng/undefined bị bỏ.
 * Dòng FAIL/STEP/INFO không chứa đường dẫn: đường dẫn đi qua `formatDeployDetail`.
 */
export function formatDeployLine(prefix: DeployPrefix, level: DeployLevel, ...parts: readonly (string | undefined)[]): string {
  return [`[${prefix}]`, level, ...parts.filter((p): p is string => p !== undefined && p !== "")].join(" ");
}

/** Dòng phụ `[deploy] <khoá>=<giá trị>`. */
export function formatDeployDetail(prefix: DeployPrefix, key: DeployDetailKey, value: string): string {
  return `[${prefix}] ${key}=${value}`;
}
