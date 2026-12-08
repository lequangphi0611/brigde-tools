import type { Context } from "hono";
import { projectScopeOf as scopeOf } from "../contexts/identity-access/domain/tool-access.ts";
import type { ProjectScope } from "../shared/project-scope.ts";
import { userAccessOf } from "./identity/current-user.ts";

/**
 * Phạm vi project của người dùng hiện tại trong `tool` (030, D-5), như `currentViewer`. Quyền do cổng phân quyền gắn
 * vào context; chưa có (route chưa qua cổng) hoặc tool không được cấp (cổng đã phải chặn) thì ném (500), không bao giờ mở rộng phạm vi.
 */
export function projectScopeOf(tool: string): (c: Context) => ProjectScope {
  return (c) => {
    const access = userAccessOf(c);
    if (!access) throw new Error("projectScopeOf: request chưa qua cổng phân quyền");
    const scope = scopeOf(access, tool);
    if (!scope) throw new Error(`projectScopeOf: người dùng không có tool ${tool}`);
    return scope;
  };
}
