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
  /** Mọi link, mới nhất trước (`created_at` giảm, rồi `id` giảm). Chỉ đọc. */
  list(): Invite[];
  /** Ghi `stoppedAt`/`stoppedBy`. Người gọi đã kiểm `stopDecision`. */
  markStopped(id: InviteId, at: string, by: UserId): void;
}
