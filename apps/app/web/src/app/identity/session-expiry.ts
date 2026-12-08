import type { QueryClient } from "@tanstack/react-query";
import { installSessionExpiryInterceptor, onSessionLost } from "../../shared/api/session-expiry.ts";

interface Navigator {
  readonly history: { push: (href: string) => void };
}

/**
 * 401 giữa chừng (phiên bị thu hồi, hết hạn khi trang đang mở): xoá cache rồi điều hướng `/login?redirect=<trang hiện tại>`
 * (hoặc `/setup`). Bỏ qua khi đã ở `/login`/`/setup`.
 */
export function installSessionExpiry(router: Navigator, client: QueryClient): void {
  onSessionLost((reason) => {
    const { pathname, search } = window.location;
    if (pathname === "/login" || pathname === "/setup") return;
    client.clear();
    router.history.push(reason === "setup_required" ? "/setup" : `/login?redirect=${encodeURIComponent(pathname + search)}`);
  });
  installSessionExpiryInterceptor();
}
