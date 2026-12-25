import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { Role } from "./session.ts";

/** Quyền theo tool và project (030, D-1). Thuần: không I/O. */
export type ToolId = string;
/** Id project của tool; chuỗi mờ với Identity (translator: `TrackedProject.id`). */
export type ProjectRef = string;

/** Định danh của route nền tảng; không phải tool cấp được. */
export const APP_TOOL = "app";
export const MAX_PROJECT_REF_LENGTH = 200;

export interface GrantableTool {
  readonly id: ToolId;
  /** `project`: cấp kèm danh sách project (có thể rỗng); `none`: cấp cả tool. */
  readonly scope: "project" | "none";
}

export interface ToolGrant {
  readonly tool: ToolId;
  /** Mảng (có thể rỗng) khi tool có `scope: "project"`, `null` khi `scope: "none"`. */
  readonly projects: readonly ProjectRef[] | null;
}

/** Đầu vào chưa kiểm của một quyền (từ harness, link mời, màn Thành viên). */
export interface ToolGrantInput {
  readonly tool: ToolId;
  readonly projects?: readonly ProjectRef[] | null;
}

export type UserAccess = { readonly kind: "full" } | { readonly kind: "granted"; readonly tools: readonly ToolGrant[] };

/** admin → mọi quyền ngầm định (bỏ qua mọi hàng quyền); member → các quyền đã lưu. */
export function accessOf(role: Role, grants: readonly ToolGrant[]): UserAccess {
  return role === "admin" ? { kind: "full" } : { kind: "granted", tools: grants };
}

/** Phạm vi project của người dùng trong `tool`; `null` khi tool không được cấp. */
export function projectScopeOf(access: UserAccess, tool: ToolId): ProjectScope | null {
  if (access.kind === "full") return { kind: "all" };
  const grant = access.tools.find((g) => g.tool === tool);
  if (!grant) return null;
  return grant.projects === null ? { kind: "all" } : { kind: "only", projectIds: new Set(grant.projects) };
}

/** (116, ADR-0053) `scoped`: ghi trong phạm vi project được cấp; member có tool qua cổng, handler kiểm phạm vi. */
export type ApiAccessLevel = "read" | "self" | "scoped" | "write";

export interface RouteForAccess {
  readonly tool: ToolId;
  readonly access: ApiAccessLevel;
  readonly adminOnly?: boolean;
  /** Tool hệ thống, hoặc (173) tool mới chỉ cho admin: chỉ admin, không cấp được. */
  readonly system?: boolean;
}

export type RouteDecision = "allow" | "forbidden";

/**
 * Quyết định phân quyền ở mức route (030, D-2). Không xét phạm vi project. Route công khai không đi qua đây.
 * (116) `scoped`: member có tool → allow (handler kiểm phạm vi); route tool `app` không bao giờ `scoped` (router chặn lúc dựng).
 */
export function decideRouteAccess(access: UserAccess, route: RouteForAccess): RouteDecision {
  if (access.kind === "full") return "allow";
  if (route.system) return "forbidden";
  if (route.adminOnly) return "forbidden";
  if (route.tool === APP_TOOL) return route.access === "write" || route.access === "scoped" ? "forbidden" : "allow";
  if (!access.tools.some((g) => g.tool === route.tool)) return "forbidden";
  if (route.access === "write") return "forbidden";
  return "allow";
}

export type CheckGrantsError = "tool_not_grantable" | "duplicate_tool" | "projects_required" | "projects_not_allowed" | "invalid_project";

export type CheckGrantsResult = { readonly ok: true; readonly grants: readonly ToolGrant[] } | { readonly ok: false; readonly error: CheckGrantsError };

/** Kiểm và chuẩn hoá danh sách quyền khi cấp: bỏ trùng project, sắp xếp project; tool trùng là lỗi. Thứ tự tool giữ theo danh mục. */
export function checkToolGrants(grants: readonly ToolGrantInput[], catalog: readonly GrantableTool[]): CheckGrantsResult {
  const seen = new Set<ToolId>();
  const out: ToolGrant[] = [];
  for (const g of grants) {
    const tool = catalog.find((t) => t.id === g.tool);
    if (!tool) return { ok: false, error: "tool_not_grantable" };
    if (seen.has(g.tool)) return { ok: false, error: "duplicate_tool" };
    seen.add(g.tool);
    if (tool.scope === "none") {
      if (g.projects !== undefined && g.projects !== null) return { ok: false, error: "projects_not_allowed" };
      out.push({ tool: g.tool, projects: null });
      continue;
    }
    if (g.projects === undefined || g.projects === null) return { ok: false, error: "projects_required" };
    if (g.projects.some((p) => p.length < 1 || p.length > MAX_PROJECT_REF_LENGTH)) return { ok: false, error: "invalid_project" };
    out.push({ tool: g.tool, projects: [...new Set(g.projects)].sort() });
  }
  out.sort((a, b) => catalog.findIndex((t) => t.id === a.tool) - catalog.findIndex((t) => t.id === b.tool));
  return { ok: true, grants: out };
}
