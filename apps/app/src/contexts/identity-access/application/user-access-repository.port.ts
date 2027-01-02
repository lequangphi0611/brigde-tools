import type { UserId } from "../domain/session.ts";
import type { ProjectRef, ToolGrant } from "../domain/tool-access.ts";

/** Phần chỉ đọc cho nơi cần biết ai được cấp tool từ khi nào (224). */
export interface ToolGrantDates {
  /** Mọi quyền tool đã lưu, mọi tài khoản, kèm lần được cấp gần nhất (ISO UTC; sửa quyền không đổi giờ này, 220). Không kiểm vai trò hay danh mục. */
  toolGrantDates(): Array<{ readonly userId: UserId; readonly tool: string; readonly grantedAt: string }>;
}

/** Port: quyền truy cập tool và project được cấp (030). Đồng bộ (node:sqlite). */
export interface UserAccessRepository extends ToolGrantDates {
  /** Quyền đã lưu của tài khoản, sắp theo `tool` rồi `project_id`. Không có → `[]`. `projects` luôn là mảng (rỗng nếu không có hàng project; tool `scope: "none"` do `ReadUserAccess` chuẩn hoá về `null`). Chỉ đọc. */
  grantsOf(userId: UserId): ToolGrant[];
  /** Thay toàn bộ quyền của tài khoản (xoá rồi ghi); `at` (ISO UTC từ `Clock`) là ngày cấp của tool chưa có; tool đã có giữ ngày cấp cũ (220). Gọi trong `UnitOfWork.run`. */
  replaceGrants(userId: UserId, grants: readonly ToolGrant[], at: string): void;
  /**
   * (118, ADR-0055 QĐ 4) Cộng thêm MỘT project vào quyền tool đã có (không đụng quyền khác): `added` khi ghi hàng mới, `exists` khi đã có,
   * `no_tool` khi tài khoản không có quyền tool đó (không ghi). Không kiểm vai trò hay project tồn tại. Idempotent. Gọi trong transaction
   * của bên phát event.
   */
  addProjectGrant(userId: UserId, tool: string, projectId: string): AddProjectGrantResult;
  /**
   * (120a, ADR-0056 QĐ 2) Xoá mọi hàng quyền project `projectId` của tool `tool` (mọi tài khoản, mọi vai trò); quyền tool giữ nguyên.
   * Trả số hàng đã xoá. Gọi trong transaction của bên phát event `ProjectRemoved`.
   */
  removeProjectGrants(tool: string, projectId: string): number;
  /**
   * (131) Cộng thêm quyền tool `tool` (thêm hàng tool nếu chưa có, `granted_at = at`) và các board `projects` chưa có; không đụng quyền khác,
   * không đổi `granted_at` hàng cũ. `null` = tool không theo board. Không kiểm vai trò hay board tồn tại. Idempotent. Gọi trong `UnitOfWork.run`.
   */
  addToolGrant(userId: UserId, tool: string, projects: readonly ProjectRef[] | null, at: string): void;
}

export type AddProjectGrantResult = "added" | "exists" | "no_tool";
