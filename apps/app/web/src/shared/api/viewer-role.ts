import { useQuery } from "@tanstack/react-query";

/** Khoá cache phiên (do guard gốc của `app/` nạp; `shared/` và tool chỉ đọc, không tự gọi `/api/session`). */
export const sessionQueryKey = ["app", "session"] as const;

/** Phiên (dạng tối thiểu) là admin? Chưa biết phiên (chưa nạp, ẩn danh) → `false`: chỗ gọi API chỉ admin thì đừng gọi (061). */
export function isAdminSession(session: unknown): boolean {
  const s = session as { state?: string; user?: { role?: string } } | undefined | null;
  return s?.state === "authenticated" && s.user?.role === "admin";
}

/** Username của phiên đã đăng nhập; chưa biết → `null`. */
export function sessionUsername(session: unknown): string | null {
  const s = session as { state?: string; user?: { username?: string } } | undefined | null;
  return s?.state === "authenticated" ? (s.user?.username ?? null) : null;
}

/** Username của người đang xem (đọc cache phiên, không fetch). */
export function useViewerName(): string | null {
  const { data } = useQuery({ queryKey: sessionQueryKey, enabled: false, staleTime: Infinity });
  return sessionUsername(data);
}

/** Người xem hiện tại là admin (061): đọc cache phiên, không fetch. Dùng để không gọi API `adminOnly` khi là member. */
export function useIsAdmin(): boolean {
  const { data } = useQuery({ queryKey: sessionQueryKey, enabled: false, staleTime: Infinity });
  return isAdminSession(data);
}
