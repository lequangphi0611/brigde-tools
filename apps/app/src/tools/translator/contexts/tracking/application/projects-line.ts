import type { AddProjectResult } from "./add-project.ts";
import type { ChangeCloseRuleResult } from "./change-close-rule.ts";
import type { InspectCloseRuleResult } from "./inspect-close-rule.ts";
import type { InspectProjectResult } from "./inspect-project.ts";
import type { RemoveProjectResult } from "./remove-project.ts";
import type { SelfGrantProjectResult } from "./self-grant-project.ts";
import type { SetBoardScanResult } from "./set-board-scan.ts";
import type { SetProjectRestrictedResult } from "./set-project-restricted.ts";

/** Dòng log kiểm project (013b). Chỉ mã và số: không owner, số project GitHub, title, URL (005b AC-27). */
export function formatInspectLine(result: InspectProjectResult, ms: number): string {
  switch (result.kind) {
    case "ok":
      return `[projects] INSPECT OK fields=${result.description.singleSelectFields.length} items=${result.description.itemCount} ms=${Math.max(0, Math.round(ms))}`;
    case "invalid":
      return `[projects] INSPECT INVALID reason=${result.reason}`;
    case "already_tracked":
      return `[projects] INSPECT DUPLICATE project=${result.seq}`;
    case "owner_not_allowed":
      return "[projects] INSPECT OWNER_NOT_ALLOWED";
    case "tracked_not_granted":
      return `[projects] INSPECT NOT_GRANTED project=${result.seq}`;
    case "self_grantable":
      return `[projects] INSPECT SELF_GRANTABLE project=${result.seq}`;
    case "github_failed":
      return `[projects] INSPECT FAIL reason=${result.reason}`;
  }
}

/** Dòng log thêm project (013b; 118: `by` = `userId` của người thêm, chỉ in khi `added`). */
export function formatAddLine(result: AddProjectResult, by: number): string {
  switch (result.kind) {
    case "added":
      return `[projects] ADD project=${result.seq} reactivated=${result.reactivated ? 1 : 0} by=${by}`;
    case "already_tracked":
      return `[projects] ADD DUPLICATE project=${result.seq}`;
    case "owner_not_allowed":
      return "[projects] ADD OWNER_NOT_ALLOWED";
    case "tracked_not_granted":
      return `[projects] ADD NOT_GRANTED project=${result.seq}`;
    case "self_grantable":
      return `[projects] ADD SELF_GRANTABLE project=${result.seq}`;
    case "invalid":
      return `[projects] ADD INVALID reason=${result.reason}`;
  }
}

/** Lý do từ chối tự cấp trong dòng log (119, D-9). */
const SELF_GRANT_DENIED: Record<Exclude<SelfGrantProjectResult["kind"], "granted">, string> = {
  already_tracked: "already_granted",
  tracked_not_granted: "restricted",
  owner_not_allowed: "owner_not_allowed",
  not_tracked: "not_tracked",
  invalid: "invalid",
};

/** Dòng log tự cấp (119, D-9): chỉ mã, số và `userId` của người tự cấp; `project` khi có hàng; không owner, URL, title. */
export function formatSelfGrantLine(result: SelfGrantProjectResult, by: number): string {
  if (result.kind === "granted") return `[projects] SELF_GRANT project=${result.seq} by=${by}`;
  const project = "seq" in result ? ` project=${result.seq}` : "";
  return `[projects] SELF_GRANT DENIED reason=${SELF_GRANT_DENIED[result.kind]}${project} by=${by}`;
}

/** Dòng log đặt/bỏ "board hạn chế" (119, D-9): chỉ `seq`, giá trị và `userId` của admin. */
export function formatRestrictedLine(result: SetProjectRestrictedResult, by: number): string {
  return result.kind === "ok" ? `[projects] RESTRICTED project=${result.seq} value=${result.restricted ? 1 : 0} by=${by}` : `[projects] RESTRICTED NOT_FOUND by=${by}`;
}

/** Dòng log tạm dừng quét hay quét lại một board (018): chỉ `seq`, trạng thái và `userId` của admin. */
export function formatBoardScanLine(result: SetBoardScanResult, by: number): string {
  return result.kind === "ok" ? `[projects] SCAN project=${result.seq} state=${result.scan.state} changed=${result.changed ? 1 : 0} by=${by}` : `[projects] SCAN NOT_FOUND by=${by}`;
}

/** Dòng log khi admin đặt danh sách owner cho phép (118, D-6): chỉ số owner, không tên. */
export function formatMemberOwnersLine(count: number): string {
  return `[projects] MEMBER_OWNERS count=${count}`;
}

/** Số hàng quyền và số link mời đã đổi khi thu hồi board đã gỡ (Identity, qua composition root). */
export interface RevokedCounts {
  readonly grants: number;
  readonly invites: number;
}

/**
 * Dòng log gỡ board (120a, D-9): chỉ mã, số và `userId` của người gỡ; không owner, URL, title. `revoked` chỉ in khi `removed`
 * (vắng → 0).
 */
export function formatRemoveLine(result: RemoveProjectResult, by: number, revoked: RevokedCounts = { grants: 0, invites: 0 }): string {
  switch (result.kind) {
    case "removed":
      return `[projects] REMOVE project=${result.seq} by=${by} purged=${result.purged} kept=${result.kept} grants=${revoked.grants} invites=${revoked.invites}`;
    case "denied":
      return `[projects] REMOVE DENIED reason=${result.reason} project=${result.seq} by=${by}`;
    case "project_not_found":
      return `[projects] REMOVE NOT_FOUND by=${by}`;
  }
}

/**
 * Dòng log sửa quy tắc đóng (120b, D-7): chỉ mã, số và `userId` của người sửa; không tên field, tên option, owner, URL, title (tên cột
 * có thể là dữ liệu công ty), không số member hay số link mời.
 */
export function formatCloseRuleLine(result: ChangeCloseRuleResult, by: number): string {
  switch (result.kind) {
    case "changed":
      return `[projects] CLOSE_RULE project=${result.seq} by=${by} field=${result.rule.statusField === null ? "none" : "set"} closed=${result.rule.closedStatuses.length} changed=${result.changed}`;
    case "denied":
      return `[projects] CLOSE_RULE DENIED reason=${result.reason} project=${result.seq} by=${by}`;
    case "project_not_found":
      return `[projects] CLOSE_RULE NOT_FOUND by=${by}`;
    case "invalid":
      return `[projects] CLOSE_RULE INVALID reason=${result.reason} by=${by}`;
  }
}

/** Dòng log kiểm quy tắc đóng cho hộp sửa (120b, D-7): như `formatCloseRuleLine`, chỉ mã, số và `userId`. */
export function formatCloseRuleInspectLine(result: InspectCloseRuleResult, by: number): string {
  switch (result.kind) {
    case "ok":
      return `[projects] CLOSE_RULE INSPECT OK project=${result.seq} by=${by}`;
    case "denied":
      return `[projects] CLOSE_RULE INSPECT DENIED reason=${result.reason} project=${result.seq} by=${by}`;
    case "project_not_found":
      return `[projects] CLOSE_RULE INSPECT NOT_FOUND by=${by}`;
    case "github_failed":
      return `[projects] CLOSE_RULE INSPECT FAIL reason=${result.reason} project=${result.seq} by=${by}`;
  }
}
