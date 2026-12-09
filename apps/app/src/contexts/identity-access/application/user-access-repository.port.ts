import type { UserId } from "../domain/session.ts";
import type { ToolGrant } from "../domain/tool-access.ts";

/** Port: quyền truy cập tool và project được cấp (030). Đồng bộ (node:sqlite). */
export interface UserAccessRepository {
  /** Quyền đã lưu của tài khoản, sắp theo `tool` rồi `project_id`. Không có → `[]`. `projects` luôn là mảng (rỗng nếu không có hàng project; tool `scope: "none"` do `ReadUserAccess` chuẩn hoá về `null`). Chỉ đọc. */
  grantsOf(userId: UserId): ToolGrant[];
  /** Thay toàn bộ quyền của tài khoản (xoá rồi ghi); `at` (ISO UTC từ `Clock`) là `granted_at` của mọi hàng. Gọi trong `UnitOfWork.run`. */
  replaceGrants(userId: UserId, grants: readonly ToolGrant[], at: string): void;
}
