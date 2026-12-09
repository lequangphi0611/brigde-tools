import type { GrantableProject } from "../domain/invite.ts";
import type { ToolId } from "../domain/tool-access.ts";

/**
 * Port đọc: danh mục project cấp được của tool (058, D-4). Identity không đọc bảng của tool; adapter ở nền tảng
 * bọc nguồn của tool. Chỉ đọc, đồng bộ.
 */
export interface GrantableProjectCatalog {
  /** Project đang theo dõi của `tool` theo thứ tự hiển thị; tool `scope: "none"` hoặc không có → `[]`. */
  projectsOf(tool: ToolId): readonly GrantableProject[];
}
