import type { Invite, InviteId } from "../domain/invite.ts";
import type { UserId } from "../domain/session.ts";

/** Dữ liệu link mời mới (chưa có `id`, chưa dừng). */
export type NewInvite = Omit<Invite, "id" | "stoppedAt" | "stoppedBy">;

/** Port: link mời (058). Đồng bộ (node:sqlite). Ghi gọi trong `UnitOfWork.run` của use case. */
export interface InviteRepository {
  /** Thêm link mời, trả `id` mới. Token trùng thì ném (UNIQUE). */
  add(invite: NewInvite): InviteId;
  /** `null` khi không có. */
  findById(id: InviteId): Invite | null;
  /** Tra link theo token chính xác (059); `null` khi không có. Chỉ đọc. */
  findByToken(token: string): Invite | null;
  /** Ghi link nguồn của tài khoản mới (059). Mỗi tài khoản tối đa một hàng (PRIMARY KEY). Gọi trong `UnitOfWork.run`. */
  recordSignup(userId: UserId, inviteId: InviteId, at: string): void;
  /** Link nguồn của từng tài khoản (033): userId → inviteId; tài khoản không qua link vắng mặt. Chỉ đọc. */
  signupSources(): ReadonlyMap<UserId, InviteId>;
  /** Số tài khoản đã vào theo link (059); link không ai vào không có trong map. Chỉ đọc. */
  signupCounts(): ReadonlyMap<InviteId, number>;
  /** Số tài khoản đã vào qua một link (059); 0 khi chưa ai. Chỉ đọc. */
  signupCountOf(inviteId: InviteId): number;
  /** Mọi link, mới nhất trước (`created_at` giảm, rồi `id` giảm). Chỉ đọc. */
  list(): Invite[];
  /** Ghi `stoppedAt`/`stoppedBy`. Người gọi đã kiểm `stopDecision`. */
  markStopped(id: InviteId, at: string, by: UserId): void;
  /**
   * (120a, ADR-0056 QĐ 2; bổ sung ADR-0032) Bỏ `projectId` khỏi quyền mẫu tool `tool` của MỌI link (mọi trạng thái). Quyền mẫu còn
   * `projects: []` giữ nguyên; không đổi trạng thái, token, hạn. Trả số link đã đổi. Gọi trong transaction của bên phát event.
   */
  removeProjectFromTemplates(tool: string, projectId: string): number;
}
