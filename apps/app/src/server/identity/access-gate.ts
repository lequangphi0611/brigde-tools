import type { ApiGuard } from "../api-route.ts";
import { decideRouteAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import { isAdminOnlyTool } from "../tool-catalog.ts";
import { currentUserOf, setUserAccess } from "./current-user.ts";
import type { IdentityApiDeps } from "./identity-deps.ts";
import { createSessionGate, PASSWORD_CHANGE_ALLOWED } from "./session-gate.ts";

/**
 * Cổng phân quyền (030, D-3) = cổng phiên (029) + quyết định theo vai trò và quyền. Thứ tự: route công khai → qua;
 * ngoại lệ probe → qua (không có người dùng); `setup_required`/không phiên → 401; có phiên → đọc quyền từ DB
 * (mỗi request, không cache) → buộc đổi mật khẩu (060) → 403 `password_change_required` → `decideRouteAccess` → `403 { error: "forbidden" }` hoặc gắn người dùng + quyền vào context.
 * Chạy trước kiểm Content-Type (401 < 403 < 415). Không log khi từ chối.
 */
export function createAccessGate(identity: IdentityApiDeps): ApiGuard {
  const session = createSessionGate(identity);
  return (c, route) => {
    const denied = session(c, route);
    if (denied) return denied;
    if (route.public) return null;
    const user = currentUserOf(c);
    if (!user) return null; // ngoại lệ probe vận hành: không có người dùng, không phân quyền
    if (user.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.includes(`${route.method} ${route.path}`)) {
      return c.json({ error: "password_change_required" }, 403); // 060: trước `forbidden`, sau 401
    }
    const access = identity.readAccess.of(user);
    const decision = decideRouteAccess(access, { tool: route.tool, access: route.access, adminOnly: route.adminOnly, system: isAdminOnlyTool(route.tool) });
    if (decision === "forbidden") return c.json({ error: "forbidden" }, 403);
    setUserAccess(c, access);
    return null;
  };
}
