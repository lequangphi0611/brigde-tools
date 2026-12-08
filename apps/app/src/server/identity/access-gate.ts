import type { ApiGuard } from "../api-route.ts";
import { decideRouteAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import { isSystemTool } from "../tool-catalog.ts";
import { currentUserOf, setUserAccess } from "./current-user.ts";
import type { IdentityApiDeps } from "./identity-deps.ts";
import { createSessionGate } from "./session-gate.ts";

/**
 * Cổng phân quyền (030, D-3) = cổng phiên (029) + quyết định theo vai trò và quyền. Thứ tự: route công khai → qua;
 * ngoại lệ probe → qua (không có người dùng); `setup_required`/không phiên → 401; có phiên → đọc quyền từ DB
 * (mỗi request, không cache) → `decideRouteAccess` → `403 { error: "forbidden" }` hoặc gắn người dùng + quyền vào context.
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
    const access = identity.readAccess.of(user);
    const decision = decideRouteAccess(access, { tool: route.tool, access: route.access, adminOnly: route.adminOnly, system: isSystemTool(route.tool) });
    if (decision === "forbidden") return c.json({ error: "forbidden" }, 403);
    setUserAccess(c, access);
    return null;
  };
}
