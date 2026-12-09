import type { RouterContext } from "./root-route.ts";

/** Ném khi người dùng không có quyền dùng tool của route (030): `app/` vẽ trang chưa được cấp quyền, URL giữ nguyên. */
export class ToolAccessDenied extends Error {
  readonly toolId: string;
  constructor(toolId: string) {
    super(`no access to tool ${toolId}`);
    this.name = "ToolAccessDenied";
    this.toolId = toolId;
  }
}

/** Ném khi member vào trang chỉ admin của tool họ được dùng (061): `app/` vẽ trang chưa được cấp quyền biến thể `admin`. */
export class AdminOnlyDenied extends Error {
  readonly toolId: string;
  constructor(toolId: string) {
    super(`admin only page of tool ${toolId}`);
    this.name = "AdminOnlyDenied";
    this.toolId = toolId;
  }
}

let adminGuard: ((context: RouterContext) => Promise<boolean>) | null = null;

/** `app/` đăng ký guard chỉ admin (trả true khi cần chặn). */
export function setAdminGuard(guard: (context: RouterContext) => Promise<boolean>): void {
  adminGuard = guard;
}

/** Gọi trong `beforeLoad` của trang chỉ admin, SAU `requireTool` (061): member → ném `AdminOnlyDenied`; admin / chưa biết phiên → qua. */
export async function requireAdminPage(toolId: string, context: RouterContext): Promise<void> {
  if (await adminGuard?.(context)) throw new AdminOnlyDenied(toolId);
}

let toolGuard: ((toolId: string, context: RouterContext) => Promise<void>) | null = null;

/** `app/` đăng ký guard theo tool; `shared/` không import `app/`. */
export function setToolGuard(guard: (toolId: string, context: RouterContext) => Promise<void>): void {
  toolGuard = guard;
}

/**
 * Gọi ĐẦU `beforeLoad` của mọi route thuộc một tool (030): chạy sau guard phiên của route gốc, trước mọi guard riêng của tool
 * (không gọi `/api/onboarding`, không chuyển `/onboarding`). Không có quyền thì ném `ToolAccessDenied`.
 */
export async function requireTool(toolId: string, context: RouterContext): Promise<void> {
  await toolGuard?.(toolId, context);
}
