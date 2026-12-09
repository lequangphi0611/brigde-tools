import { accessOf, type GrantableTool, type UserAccess } from "../domain/tool-access.ts";
import type { CurrentUser } from "./current-user.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";

/**
 * Quyền của người dùng hiện tại (030, D-7). Đọc DB mỗi lần gọi (không cache): thu hồi có hiệu lực ở request kế tiếp.
 * Admin → `full`, không đọc bảng quyền. Hàng quyền của tool không còn trong danh mục bị bỏ qua; tool `scope: "none"` có `projects: null`; sắp theo thứ tự danh mục.
 */
export class ReadUserAccess {
  constructor(private readonly deps: { access: UserAccessRepository; catalog: readonly GrantableTool[] }) {}

  of(user: Pick<CurrentUser, "userId" | "role">): UserAccess {
    if (user.role === "admin") return accessOf("admin", []);
    const { access, catalog } = this.deps;
    const order = (id: string) => catalog.findIndex((t) => t.id === id);
    const grants = access
      .grantsOf(user.userId)
      .flatMap((g) => {
        const tool = catalog.find((t) => t.id === g.tool);
        return tool ? [{ tool: g.tool, projects: tool.scope === "none" ? null : g.projects }] : [];
      })
      .sort((a, b) => order(a.tool) - order(b.tool));
    return accessOf("member", grants);
  }
}
