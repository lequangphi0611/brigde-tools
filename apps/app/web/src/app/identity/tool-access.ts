import type { ToolBell, ToolDefinition, ToolNavItem } from "../../shared/router/tool-definition.ts";
import type { SessionDto } from "./api.ts";

/**
 * Tool hiển thị với người dùng (030, D-8): admin thấy mọi tool; member chỉ tool có trong `access.tools` và không phải tool hệ thống.
 * Chưa biết phiên (chưa đăng nhập, lỗi mạng): giữ nguyên danh sách (fail open như guard; server vẫn chặn).
 */
export function visibleTools(tools: readonly ToolDefinition[], session: SessionDto | null | undefined): readonly ToolDefinition[] {
  if (session?.state !== "authenticated") return tools;
  if (session.user.role === "admin") return tools;
  const granted = new Set(session.access.tools.map((t) => t.tool));
  return tools.filter((t) => t.system !== true && granted.has(t.id));
}

/** Tool có banner được mount (092 D-10): tool hiển thị có `banner`, chỉ khi đã đăng nhập (không fail open: không request API của tool người xem không có). */
export function bannerTools(tools: readonly ToolDefinition[], session: SessionDto | null | undefined): readonly ToolDefinition[] {
  if (session?.state !== "authenticated") return [];
  return visibleTools(tools, session).filter((t) => t.banner !== undefined);
}

/** Mục sidebar của tool hiển thị với người xem (061): member không thấy mục `adminOnly`; chưa biết phiên → giữ hết (fail open). */
export function visibleNavItems(tool: ToolDefinition, session: SessionDto | null | undefined): readonly ToolNavItem[] {
  if (session?.state !== "authenticated" || session.user.role === "admin") return tool.nav;
  return tool.nav.filter((item) => item.adminOnly !== true);
}

/** Chuông của tool hiển thị đầu tiên có chuông (103: mọi người thấy tool, admin hay member); chưa biết phiên → giữ (fail open, server vẫn chặn). */
export function visibleBell(tools: readonly ToolDefinition[], session: SessionDto | null | undefined): ToolBell | null {
  return visibleTools(tools, session).find((t) => t.bell !== undefined)?.bell ?? null;
}

/**
 * Mục "GitHub login" trên `/account` (104, Câu hỏi 6): chỉ người thấy Issue Translator (admin luôn; member có quyền translator).
 * Chưa biết phiên → không hiện (mục không phải lối vào tool; API vẫn mở cho mọi người đã đăng nhập).
 */
export function showsGitHubLogin(session: SessionDto | null | undefined): boolean {
  if (session?.state !== "authenticated") return false;
  return session.user.role === "admin" || session.access.tools.some((t) => t.tool === "translator");
}

/** Route chỉ admin: member → `"admin_only"`; admin hoặc chưa biết phiên → null (server vẫn chặn). */
export function adminRouteTarget(session: SessionDto | null | undefined): "admin_only" | null {
  return session?.state === "authenticated" && session.user.role !== "admin" ? "admin_only" : null;
}

export type ToolAccessTarget = "no_access";

/** Route thuộc `toolId` (null = route nền tảng) mà người dùng không thấy tool đó → `"no_access"` (vẽ trang chưa được cấp quyền); còn lại null. */
export function toolAccessTarget(toolId: string | null, tools: readonly ToolDefinition[], session: SessionDto | null | undefined): ToolAccessTarget | null {
  if (toolId === null || session?.state !== "authenticated") return null;
  return visibleTools(tools, session).some((t) => t.id === toolId) ? null : "no_access";
}

/** Biến thể trang chưa được cấp quyền: không thấy tool nào (a) hay có tool nhưng không có tool của route (b). */
export function noAccessReason(tools: readonly ToolDefinition[], session: SessionDto | null | undefined): "no-tools" | "tool" {
  return visibleTools(tools, session).length === 0 ? "no-tools" : "tool";
}

export interface NoAccessCopy {
  readonly title: string;
  readonly message: string;
  readonly hint: string;
  readonly link: string;
}

/** Copy chốt ở spec 030 (mục UI). `toolName` = `ToolDefinition.name` của tool bị từ chối (chỉ dùng cho biến thể b). */
export function noAccessCopy(reason: "no-tools" | "tool" | "admin", toolName: string): NoAccessCopy {
  if (reason === "admin") {
    return { title: "Không có quyền truy cập", message: "Trang này chỉ dành cho admin. Liên hệ admin nếu bạn cần xem.", hint: `Các trang khác của ${toolName} vẫn dùng bình thường.`, link: "Mở trang Tài khoản" };
  }
  const hint = "Khi admin đã cấp quyền, tải lại trang này để thấy tool.";
  const link = "Mở trang Tài khoản";
  return reason === "no-tools"
    ? { title: "Chưa có tool nào", message: "Tài khoản của bạn chưa được cấp tool nào. Liên hệ admin để được cấp quyền.", hint, link }
    : { title: "Không có quyền truy cập", message: `Bạn chưa được cấp quyền dùng ${toolName}. Liên hệ admin nếu bạn cần dùng.`, hint, link };
}

/** Tool sở hữu `/` (Inbox của Issue Translator): người thấy nó thì `/` giữ nguyên. */
const ROOT_TOOL = "translator";

/**
 * Trang mặc định của `/` (088 D-6, AC-7): người dùng không thấy tool sở hữu `/` nhưng thấy tool khác → `landing` của tool hiển thị đầu tiên
 * nếu là mục nav người xem thấy (090), không thì `to` của mục nav hiển thị đầu tiên (đã lọc `visibleNavItems`) của tool đó. `null` (ở lại `/`) khi: chưa biết phiên, admin, thấy translator, không thấy tool nào
 * (giữ trang "Chưa có tool nào" của 030), hoặc tool đầu không có mục nav nào cho người xem.
 */
export function defaultLanding(tools: readonly ToolDefinition[], session: SessionDto | null | undefined): ToolNavItem["to"] | null {
  if (session?.state !== "authenticated" || session.user.role === "admin") return null;
  const visible = visibleTools(tools, session);
  if (visible.length === 0 || visible.some((t) => t.id === ROOT_TOOL)) return null;
  const first = visible[0];
  if (first === undefined) return null;
  const items = visibleNavItems(first, session);
  if (first.landing !== undefined && items.some((item) => item.to === first.landing)) return first.landing;
  return items[0]?.to ?? null;
}
