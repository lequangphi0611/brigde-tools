import type { JiraFlavor, JiraServerProbe, JiraUnreachableReason } from "../../../shared/ports/jira-gateway.port.ts";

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

/** Version của Jira Cloud (102 D-3): như bản chặt, thêm hậu tố `-` tuỳ chọn (`1001.0.0-SNAPSHOT`, `1.2.3-rc.1`), tối đa 40 ký tự. */
const CLOUD_VERSION = /^\d+(\.\d+){0,3}(-[A-Za-z0-9]+(\.[A-Za-z0-9]+)*)?$/;

/** Dạng phiên bản Jira Cloud nhận được (102 D-3, chỉ dùng khi `deploymentType` là Cloud). */
export function isCloudJiraVersion(v: string): boolean {
  return v.length <= VERSION_MAX_LENGTH && CLOUD_VERSION.test(v);
}

/**
 * Các số của phần số đầu của phiên bản Cloud (102 D-3): `"1001.0.0-SNAPSHOT"` → `[1001, 0, 0]`; sai dạng → `[]`. Không đổi
 * `versionNumbersOf` (bản chặt của Server giữ nguyên hành vi 088).
 */
export function cloudVersionNumbersOf(version: string): number[] {
  if (!isCloudJiraVersion(version)) return [];
  return (version.split("-")[0] ?? "").split(".").map(Number);
}

const isCloudDeployment = (deploymentType: string | null): boolean => deploymentType !== null && deploymentType.toLowerCase() === "cloud";
const isVersionNumbers = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((n) => Number.isSafeInteger(n) && (n as number) >= 0);
const DEPLOYMENT_TYPE_MAX_LENGTH = 20;

/**
 * Các trường của thân 2xx `serverInfo` → probe (088 D-4, 102 D-3), dùng chung cho adapter: `version` qua `isJiraVersion` (chặt) → `ok`;
 * không qua mà `deploymentType` là Cloud (không phân biệt hoa thường) và `version` qua `isCloudJiraVersion` → `ok` (số lấy từ phần số đầu);
 * còn lại `not_jira`. `versionNumbers` chỉ giữ nếu là mảng số nguyên ≥ 0 không rỗng (không thì tách từ `version`); `deploymentType` chỉ giữ
 * nếu là chuỗi ≤ 20 ký tự (không thì `null`). Không giữ trường nào khác. Server (không Cloud) giữ đúng hành vi 088. Thuần.
 */
export function serverInfoOf(raw: { readonly version?: unknown; readonly versionNumbers?: unknown; readonly deploymentType?: unknown }): JiraServerProbe {
  const { version, versionNumbers } = raw;
  const deploymentType = typeof raw.deploymentType === "string" && raw.deploymentType.length <= DEPLOYMENT_TYPE_MAX_LENGTH ? raw.deploymentType : null;
  if (typeof version !== "string") return { kind: "not_jira" };
  const strict = isJiraVersion(version);
  if (!strict && !(isCloudDeployment(deploymentType) && isCloudJiraVersion(version))) return { kind: "not_jira" };
  return {
    kind: "ok",
    version,
    versionNumbers: isVersionNumbers(versionNumbers) ? [...versionNumbers] : strict ? versionNumbersOf(version) : cloudVersionNumbersOf(version),
    deploymentType,
  };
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
  if (isCloudDeployment(info.deploymentType)) return "cloud";
  return atLeast(info.versionNumbers, PAT_MIN_VERSION) ? "supported" : "unsupported";
}

/**
 * Loại Jira phát hiện từ một lần Kiểm tra (102 D-3): `ok` với `pat` `cloud` → `cloud`, `ok` khác → `server`; kết quả không `ok` → `null`
 * (không chọn sẵn, admin tự chọn). Suy ra từ `pat` thay vì thêm khoá vào DTO 088 (hình dạng `result` giữ nguyên cho test/e2e đã khoá). Thuần.
 */
export function detectedFlavorOf(check: JiraServerCheck): JiraFlavor | null {
  if (check.kind !== "ok") return null;
  return check.pat === "cloud" ? "cloud" : "server";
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
