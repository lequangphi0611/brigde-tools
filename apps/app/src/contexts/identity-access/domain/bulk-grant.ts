import type { Role, UserAccount } from "./session.ts";
import { checkToolGrants, type CheckGrantsError, type GrantableTool, type ProjectRef, type ToolGrant, type ToolGrantInput, type ToolId } from "./tool-access.ts";

/** Cấp thêm quyền (131, D-1): cộng thêm một tool (kèm board nếu tool theo board) cho nhiều member. Thuần: không I/O. */
export type GrantToAddError = CheckGrantsError | "project_not_found";

export type GrantToAddResult = { readonly ok: true; readonly grant: ToolGrant } | { readonly ok: false; readonly error: GrantToAddError };

/**
 * Kiểm quyền cần cộng thêm: tool trong danh mục; tool theo board phải có ≥ 1 board và board phải đang theo dõi (`projectsOf`);
 * tool không theo board không nhận board. Kết quả chuẩn hoá như `checkToolGrants` (bỏ trùng, sắp xếp board).
 */
export function checkGrantToAdd(input: ToolGrantInput, catalog: readonly GrantableTool[], projectsOf: (tool: ToolId) => readonly ProjectRef[]): GrantToAddResult {
  const checked = checkToolGrants([input], catalog);
  if (!checked.ok) return checked;
  const grant = checked.grants[0]!;
  if (grant.projects === null) return { ok: true, grant };
  if (grant.projects.length === 0) return { ok: false, error: "projects_required" };
  const tracked = new Set(projectsOf(grant.tool));
  if (grant.projects.some((p) => !tracked.has(p))) return { ok: false, error: "project_not_found" };
  return { ok: true, grant };
}

export type GrantTargetOutcome = "eligible" | "not_found" | "skipped_admin" | "skipped_locked";

/** Người nhận (user chốt 2026-12-23): bỏ qua admin (đã có mọi quyền) rồi tới tài khoản đang khoá. */
export function grantTargetOutcome(target: { readonly role: Role; readonly lockedAt: UserAccount["lockedAt"] } | null): GrantTargetOutcome {
  if (target === null) return "not_found";
  if (target.role === "admin") return "skipped_admin";
  if (target.lockedAt !== null) return "skipped_locked";
  return "eligible";
}

export type GrantAddition =
  | { readonly kind: "unchanged" }
  | { readonly kind: "add"; readonly toolAdded: boolean; readonly projects: readonly ProjectRef[] | null };

/**
 * Phần còn thiếu của một người so với quyền cần cộng thêm. `existing` = quyền tool đang có (`undefined` nếu chưa có tool).
 * Tool không theo board: có tool rồi là đủ. Tool theo board: chỉ thêm board chưa có, không bỏ board nào.
 */
export function grantAddition(existing: ToolGrant | undefined, grant: ToolGrant): GrantAddition {
  if (existing === undefined) return { kind: "add", toolAdded: true, projects: grant.projects };
  if (grant.projects === null) return { kind: "unchanged" };
  const have = new Set(existing.projects ?? []);
  const missing = grant.projects.filter((p) => !have.has(p));
  return missing.length === 0 ? { kind: "unchanged" } : { kind: "add", toolAdded: false, projects: missing };
}
