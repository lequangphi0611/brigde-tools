import type { JiraUnreachableReason, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import type { NeedsReentryReason } from "../domain/jira-connection.ts";

/**
 * Kết nối Jira của chính người gọi (089 D-6): body `GET|PUT|DELETE /api/worklog-assistant/connection`. Không bao giờ có token, `key`,
 * `name` Jira hay địa chỉ Jira. `reason` chỉ khi `needs_reentry`; `masked`, `updatedAt` chỉ khi có PAT (connected | needs_reentry).
 */
export interface JiraConnectionView {
  readonly state: "not_connected" | "connected" | "needs_reentry";
  readonly reason?: NeedsReentryReason;
  readonly masked?: string;
  readonly updatedAt?: string;
  readonly link: { readonly displayName: string | null; readonly linkedAt: string } | null;
}

/** Kết quả một lần hỏi Jira bằng PAT (089 D-6): `check` của `422 jira_check_failed`, `result` của `POST …/connection/check`. */
export type JiraTokenCheckDto =
  | { readonly kind: "ok" }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "identity_changed" }
  | { readonly kind: "redirect" }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Một hàng của danh sách liên kết (089 D-6, admin). Không `key`, không `name`, không dạng che. */
export interface JiraLinkRowDto {
  readonly userId: number;
  readonly username: string;
  readonly displayName: string | null;
  readonly linkedAt: string;
  readonly token: "connected" | "needs_reentry" | "not_connected";
}

/** Kết quả `whoAmI` khác `ok` → DTO (bỏ mã của `redirect`, như 088). */
export function tokenCheckOf(who: Exclude<JiraWhoAmI, { kind: "ok" }>): JiraTokenCheckDto {
  switch (who.kind) {
    case "http":
      return { kind: "http", status: who.status };
    case "unreachable":
      return { kind: "unreachable", reason: who.reason };
    case "redirect":
      return { kind: "redirect" };
    default:
      return { kind: who.kind };
  }
}

/** Trường phụ của dòng log `[jira]` từ một kết quả `whoAmI` (089 D-8): `status` (http, redirect), `cause` (unreachable). Chỉ mã. */
export function whoAmILogDetail(who: JiraWhoAmI): { readonly status?: number; readonly cause?: JiraUnreachableReason } {
  if (who.kind === "http" || who.kind === "redirect") return { status: who.status };
  if (who.kind === "unreachable") return { cause: who.reason };
  return {};
}
