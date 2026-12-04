export type ServiceLevel = "OK" | "FAIL" | "WARN" | "STATUS";

/**
 * Dòng kết quả `[service] <LEVEL> <phần…>` (quy ước như `[startup]`). Phần rỗng/undefined bị bỏ.
 * Dòng FAIL không được chứa đường dẫn hay `GH_HOST`: đường dẫn đi qua `formatServiceDetail`.
 */
export function formatServiceLine(level: ServiceLevel, ...parts: readonly (string | undefined)[]): string {
  return ["[service]", level, ...parts.filter((p): p is string => p !== undefined && p !== "")].join(" ");
}

/** Dòng phụ `[service] <khoá>=<giá trị>` (dir=, log=) in riêng để dòng FAIL không lộ đường dẫn. */
export function formatServiceDetail(key: "dir" | "log", value: string): string {
  return `[service] ${key}=${value}`;
}
