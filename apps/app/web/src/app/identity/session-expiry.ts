import type { QueryClient } from "@tanstack/react-query";
import { installSessionExpiryInterceptor, onAccessLost, onSessionLost } from "../../shared/api/session-expiry.ts";
import { isInvitePath } from "./session-guard.ts";
import { fetchSession, sessionQueryKey, type SessionDto } from "./api.ts";

interface Navigator {
  readonly history: { push: (href: string) => void };
  readonly invalidate: () => Promise<void>;
}

/**
 * 401 giữa chừng (phiên bị thu hồi, hết hạn khi trang đang mở): xoá cache rồi điều hướng `/login?redirect=<trang hiện tại>`
 * (hoặc `/setup`). Bỏ qua khi đã ở `/login`/`/setup`.
 * 403 `forbidden` (030, quyền bị thu hồi): đọc lại phiên (bỏ cache) rồi chạy lại guard (`router.invalidate()`); quyền vẫn như cũ
 * (vd. member bấm nút ghi) thì không làm gì thêm.
 */
export function installSessionExpiry(router: Navigator, client: QueryClient): void {
  onSessionLost((reason) => {
    const { pathname, search } = window.location;
    if (pathname === "/login" || pathname === "/setup" || isInvitePath(pathname)) return;
    client.clear();
    router.history.push(reason === "setup_required" ? "/setup" : `/login?redirect=${encodeURIComponent(pathname + search)}`);
  });
  const revalidate = createSessionRevalidator(router, client);
  onAccessLost(revalidate);
  installSessionExpiryInterceptor();
}

/** Đọc lại phiên rồi chạy lại guard nếu quyền/vai trò đổi (dùng cho 403 `forbidden` và chủ đề đẩy `app.session`, 052). Không chạy chồng. */
export function createSessionRevalidator(router: Navigator, client: QueryClient): () => void {
  let refreshing = false;
  return () => {
    if (refreshing) return;
    refreshing = true;
    void refreshSession(client)
      .then((changed) => (changed ? router.invalidate() : undefined))
      .finally(() => {
        refreshing = false;
      });
  };
}

/** Đọc lại `GET /api/session`, đặt vào cache; true khi quyền (hoặc vai trò) khác bản cache. Lỗi mạng / không còn đăng nhập: false (401 do interceptor lo). */
async function refreshSession(client: QueryClient): Promise<boolean> {
  const before = client.getQueryData<SessionDto>(sessionQueryKey);
  const r = await fetchSession();
  if (!r.ok) return false;
  client.setQueryData(sessionQueryKey, r.data);
  return JSON.stringify(before) !== JSON.stringify(r.data);
}
