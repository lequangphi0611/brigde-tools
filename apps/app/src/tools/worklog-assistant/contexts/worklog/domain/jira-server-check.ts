import type { JiraServerProbe, JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";

/** Jira hỗ trợ Personal Access Token từ 8.14 (vision D1). */
export const PAT_MIN_VERSION: readonly number[] = [8, 14];

/** Hỗ trợ PAT của máy chủ Jira (088 D-5). */
export type PatSupport = "supported" | "unsupported" | "cloud";

/**
 * Kết quả Kiểm tra máy chủ Jira (088 D-2): body `result` của `POST /api/worklog-assistant/admin/jira/check`.
 * Không mang URL, host, thân response hay thông điệp lỗi; `redirect` không mang mã.
 */
export type JiraServerCheck =
  | { readonly kind: "ok"; readonly version: string; readonly pat: PatSupport }
  | { readonly kind: "auth_required" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

const VERSION = /^\d+(\.\d+){0,3}$/;
const VERSION_MAX_LENGTH = 40;

/** Dạng phiên bản Jira nhận được: `^\d+(\.\d+){0,3}$`, tối đa 40 ký tự (088 D-4). */
export function isJiraVersion(v: string): boolean {
  return v.length <= VERSION_MAX_LENGTH && VERSION.test(v);
}

/** Các số của phiên bản (`"9.12.0"` → `[9, 12, 0]`); sai dạng → `[]`. */
export function versionNumbersOf(version: string): number[] {
  return isJiraVersion(version) ? version.split(".").map(Number) : [];
}

function atLeast(numbers: readonly number[], min: readonly number[]): boolean {
  for (let i = 0; i < min.length; i++) {
    const n = numbers[i] ?? 0;
    const m = min[i] ?? 0;
    if (n !== m) return n > m;
  }
  return numbers.length > 0;
}

/**
 * Hỗ trợ PAT (088 D-5): `deploymentType` = Cloud (không phân biệt hoa thường) → `cloud`; `versionNumbers` ≥ 8.14 → `supported`;
 * còn lại (kể cả mảng rỗng) → `unsupported`.
 */
export function patSupportOf(info: { readonly versionNumbers: readonly number[]; readonly deploymentType: string | null }): PatSupport {
  if (info.deploymentType !== null && info.deploymentType.toLowerCase() === "cloud") return "cloud";
  return atLeast(info.versionNumbers, PAT_MIN_VERSION) ? "supported" : "unsupported";
}

/** Probe của cổng → DTO Kiểm tra (088 D-2). */
export function jiraServerCheckOf(probe: JiraServerProbe): JiraServerCheck {
  switch (probe.kind) {
    case "ok":
      return { kind: "ok", version: probe.version, pat: patSupportOf(probe) };
    case "auth_required":
      return { kind: "auth_required" };
    case "redirect":
      return { kind: "redirect" };
    case "http":
      return { kind: "http", status: probe.status };
    case "not_jira":
      return { kind: "not_jira" };
    case "unreachable":
      return { kind: "unreachable", reason: probe.reason };
  }
}
