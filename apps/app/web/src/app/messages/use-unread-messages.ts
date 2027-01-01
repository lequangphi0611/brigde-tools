import { usePolledQuery } from "../../shared/api/use-polled-query.ts";
import { useSession } from "../identity/use-session.ts";
import { fetchUnreadMessages, unreadMessagesQueryKey, type UnreadMessagesDto } from "./api.ts";

/**
 * Số chưa đọc và các tin quan trọng chưa đọc, cho menu và thanh ngang. `null` khi đang tải, lỗi, chưa đăng nhập hay phiên đang buộc đổi
 * mật khẩu (server trả 403 nên không gọi).
 */
export function useUnreadMessages(): UnreadMessagesDto | null {
  const session = useSession();
  const enabled = session?.state === "authenticated" && !session.user.mustChangePassword;
  const { value } = usePolledQuery(unreadMessagesQueryKey, fetchUnreadMessages, { enabled });
  return enabled && value.state === "ok" ? value.data : null;
}
