import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import { GRANTABLE_TOOLS } from "../tool-catalog.ts";

/** Khối "được gì" trong `/api/session` (030, D-4). Admin: mọi tool cấp được với `projects: "all"`; tool `scope: "none"`: không có `projects`. */
export type AccessDto = { readonly tools: ReadonlyArray<{ readonly tool: string; readonly projects?: "all" | readonly string[] }> };

export function accessDtoOf(access: UserAccess): AccessDto {
  if (access.kind === "full") {
    return { tools: GRANTABLE_TOOLS.map((t) => (t.scope === "none" ? { tool: t.id } : { tool: t.id, projects: "all" as const })) };
  }
  return { tools: access.tools.map((g) => (g.projects === null ? { tool: g.tool } : { tool: g.tool, projects: g.projects })) };
}
