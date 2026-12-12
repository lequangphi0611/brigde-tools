import { APP_TOOL, type GrantableTool } from "../contexts/identity-access/domain/tool-access.ts";

/**
 * Danh mục tool của nền tảng (030, D-1). Nền tảng khai, Identity chỉ nhận như dữ liệu (không import tool).
 * Thêm tool mới: khai ở đây cùng lúc với `register<Tool>Api`.
 */
export { APP_TOOL };

/** Tool cấp được cho member. `scope: "project"`: cấp kèm danh sách project; `scope: "none"`: cấp cả tool (088: Worklog Assistant). */
export const GRANTABLE_TOOLS: readonly GrantableTool[] = [
  { id: "translator", scope: "project" },
  { id: "worklog-assistant", scope: "none" },
];

/** Tool hệ thống: chỉ admin, không bao giờ cấp được (058: khu Quản trị `admin`). */
export const SYSTEM_TOOLS: readonly string[] = ["admin"];

/** Mọi `tool` hợp lệ trong metadata route. */
export const KNOWN_TOOLS: readonly string[] = [APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id), ...SYSTEM_TOOLS];

export const isSystemTool = (tool: string): boolean => SYSTEM_TOOLS.includes(tool);
