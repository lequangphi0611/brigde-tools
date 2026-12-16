import type { AddProjectResult } from "./add-project.ts";
import type { InspectProjectResult } from "./inspect-project.ts";
import type { RemoveProjectResult } from "./remove-project.ts";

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
    case "invalid":
      return `[projects] ADD INVALID reason=${result.reason}`;
  }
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
