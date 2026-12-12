import type { ResolveCredentialResult } from "./ai-credential-source.port.ts";

/**
 * (073, D-5) Port giải credential AI theo người dùng, cho tool khác (worklog 095/101) và pool (076) qua composition root.
 * Nhận `userId` số (không nhận chuỗi chủ key hay `ViewerId` thô): chỉ trả key của đúng `user:<userId>` + base URL của app,
 * không bao giờ trả key của app hay của người khác, không đọc provider AI của app (071). Đồng bộ; đọc DB + mở mỗi lần gọi
 * (không cache: thay/xoá key có hiệu lực ở lần gọi kế tiếp). Không log, không ném cho ca dự kiến.
 */
export interface UserAiCredentialSource {
  resolveForUser(userId: number): ResolveCredentialResult;
}
