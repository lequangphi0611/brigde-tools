import type { UserId } from "./session.ts";
import { checkToolGrants, type CheckGrantsError, type GrantableTool, type ProjectRef, type ToolGrant, type ToolGrantInput, type ToolId } from "./tool-access.ts";

/** Link mời (058, D-1). Thuần: thời gian nhận qua tham số (ISO UTC từ Clock). */
export type InviteId = number;

export interface Invite {
  readonly id: InviteId;
  /** Token link mời (32 byte base64url), lưu rõ; không bao giờ vào log. */
  readonly token: string;
  /** Quyền mẫu đã chuẩn hoá bằng `checkInviteTemplate`. Không có vai trò: tài khoản tạo qua link luôn là member. */
  readonly grants: readonly ToolGrant[];
  readonly createdBy: UserId;
  readonly createdAt: string;
  /** `null` = không hạn. */
  readonly expiresAt: string | null;
  readonly stoppedAt: string | null;
  readonly stoppedBy: UserId | null;
}

/** Project cấp được trong danh mục (project đang theo dõi của tool). */
export interface GrantableProject {
  readonly id: ProjectRef;
  readonly title: string | null;
  /** `owner/number`. */
  readonly ref: string;
}

export type InviteTemplateError = CheckGrantsError | "invite_needs_tool" | "invite_needs_project" | "project_not_found";

export type InviteTemplateResult = { readonly ok: true; readonly grants: readonly ToolGrant[] } | { readonly ok: false; readonly error: InviteTemplateError };

/** Kiểm quyền mẫu của link mời: ≥ 1 tool, tool `scope: "project"` ≥ 1 project, project phải nằm trong danh mục cấp được lúc tạo. */
export function checkInviteTemplate(
  input: readonly ToolGrantInput[],
  catalog: readonly GrantableTool[],
  projectsOf: (tool: ToolId) => readonly ProjectRef[],
): InviteTemplateResult {
  if (input.length === 0) return { ok: false, error: "invite_needs_tool" };
  const checked = checkToolGrants(input, catalog);
  if (!checked.ok) return checked;
  for (const g of checked.grants) {
    if (g.projects === null) continue;
    if (g.projects.length === 0) return { ok: false, error: "invite_needs_project" };
    const allowed = new Set(projectsOf(g.tool));
    if (g.projects.some((p) => !allowed.has(p))) return { ok: false, error: "project_not_found" };
  }
  return { ok: true, grants: checked.grants };
}

export const MIN_INVITE_DAYS = 1;
export const MAX_INVITE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `createdAt + days × 24 giờ` (cộng mili giây); `null` = không hạn. */
export function expiresAtOf(createdAtIso: string, days: number | null): string | null {
  if (days === null) return null;
  return new Date(new Date(createdAtIso).getTime() + days * DAY_MS).toISOString();
}

export type InviteStatus = "active" | "stopped" | "expired";

/** `stopped` ưu tiên `expired`; hết hạn khi `now >= expiresAt`. */
export function inviteStatusAt(invite: Pick<Invite, "stoppedAt" | "expiresAt">, nowIso: string): InviteStatus {
  if (invite.stoppedAt !== null) return "stopped";
  if (invite.expiresAt !== null && new Date(nowIso).getTime() >= new Date(invite.expiresAt).getTime()) return "expired";
  return "active";
}

export type StopDecision = { readonly ok: true } | { readonly ok: false; readonly error: "invite_not_active" };

/** Chỉ link `active` dừng được. */
export function stopDecision(invite: Pick<Invite, "stoppedAt" | "expiresAt">, nowIso: string): StopDecision {
  return inviteStatusAt(invite, nowIso) === "active" ? { ok: true } : { ok: false, error: "invite_not_active" };
}

export type SignupUnavailableReason = "unknown" | "stopped" | "expired";

export type SignupDecision = { readonly ok: true } | { readonly ok: false; readonly error: "invite_unavailable"; readonly reason: SignupUnavailableReason };

/** Link có tạo được tài khoản lúc `nowIso` không (059, D-1). `null` = token không khớp link nào. Ra ngoài API chỉ một mã; `reason` chỉ vào log. */
export function signupDecision(invite: Pick<Invite, "stoppedAt" | "expiresAt"> | null, nowIso: string): SignupDecision {
  if (invite === null) return { ok: false, error: "invite_unavailable", reason: "unknown" };
  const status = inviteStatusAt(invite, nowIso);
  return status === "active" ? { ok: true } : { ok: false, error: "invite_unavailable", reason: status };
}
