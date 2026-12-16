import type { AddProjectResult } from "./add-project.ts";
import type { InspectProjectResult } from "./inspect-project.ts";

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
