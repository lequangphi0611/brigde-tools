import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { ConnectionRejection } from "../domain/slack-connection.ts";

/** Một kết nối đã lưu (174): token chỉ ở dạng niêm phong và dạng che. */
export interface StoredSlackConnection {
  readonly userId: number;
  readonly workspaceId: number;
  readonly sealedToken: SealedSecret;
  readonly tokenHint: string;
  readonly teamId: string;
  readonly slackUserId: string;
  readonly enterpriseId: string | null;
  readonly rejectedReason: ConnectionRejection | null;
  readonly savedAt: string;
  readonly checkedAt: string;
}

/** Kho kết nối Slack (174). Đồng bộ. Khoá: người + workspace. */
export interface SlackConnectionRepository {
  of(userId: number, workspaceId: number): StoredSlackConnection | null;
  listOf(userId: number): readonly StoredSlackConnection[];
  /** Số người còn kết nối ở workspace này. */
  countForWorkspace(workspaceId: number): number;
  /** `enterprise_id` khác nhau của mọi kết nối trừ kết nối (userId, workspaceId). */
  otherEnterpriseIds(userId: number, workspaceId: number): readonly string[];
  /** Thêm, hoặc thay trọn kết nối cũ (kể cả đánh dấu cần nhập lại). */
  save(connection: StoredSlackConnection): void;
  /** Đánh dấu cần nhập lại, chỉ khi token vẫn là `sealedToken` và lý do khác lý do đang có. `false` = không đổi gì. */
  markRejected(userId: number, workspaceId: number, reason: ConnectionRejection, sealedToken: SealedSecret): boolean;
  /** Kiểm đạt: bỏ đánh dấu, ghi thời điểm; chỉ khi token vẫn là `sealedToken`. */
  markChecked(userId: number, workspaceId: number, at: string, sealedToken: SealedSecret): boolean;
  /** Xoá hẳn hàng. `false` khi không có. */
  delete(userId: number, workspaceId: number): boolean;
  /** Xoá hẳn kết nối của **mọi người** ở workspace này (178); trả số hàng đã xoá. */
  deleteForWorkspace(workspaceId: number): number;
}
