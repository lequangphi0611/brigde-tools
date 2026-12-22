import { useCallback, useEffect, useReducer, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchServerVersion, serverVersionQueryKey } from "./api.ts";
import { newVersionAvailable } from "./new-version-logic.ts";
import { createVersionStore } from "./version-store.ts";

/** Một store cho mỗi lần tải trang (module chỉ chạy lại khi tài liệu tải lại): mốc không đặt lại khi điều hướng, đăng nhập/xuất, remount (D-2). */
const versionStore = createVersionStore();

const isServerVersionKey = (key: readonly unknown[]): boolean => key[0] === serverVersionQueryKey[0] && key[1] === serverVersionQueryKey[1];

/**
 * Gợi ý bản mới (129): query **bật** `["app","server-version"]` (mặc định app: `staleTime: 0`, `retry: false`) nên được kiểm khi gắn,
 * khi luồng đẩy `invalidateAll` (mở/nối lại luồng sau deploy, `app.session`), và khi tab hiện lại / cửa sổ focus (listener dưới, D-4).
 * Mỗi lần thành công ghi vào store cấp module; lần hỏng ném → store không đổi (D-3). Gợi ý đọc từ store, không từ `data` của cache (D-8).
 * Không bao giờ tự tải lại: `reload` chỉ chạy khi người dùng bấm nút (D-5).
 */
export function useNewVersion(): { readonly available: boolean; readonly reload: () => void } {
  const client = useQueryClient();

  // TanStack Query 5 chỉ nghe `visibilitychange` trên `window`; nghe thêm `focus` của cửa sổ và `visibilitychange` trên tài liệu
  // (mẫu `admin/members/use-members.ts`). Hai sự kiện cùng một lượt gộp thành một lần kiểm (microtask). Lần kiểm này huỷ lần đang chạy
  // (mặc định `cancelRefetch: true`): câu trả lời chắc chắn là của server sau lúc người dùng quay lại, không phải của request gửi trước đó.
  useEffect(() => {
    let scheduled = false;
    const check = (): void => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        if (document.visibilityState === "visible") void client.invalidateQueries({ queryKey: serverVersionQueryKey });
      });
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [client]);

  // `queryClient.clear()` (đăng xuất, đổi mật khẩu) bỏ query khỏi cache: vẽ lại để observer dựng query mới trong cache, nếu không
  // `invalidateAll` của luồng đẩy và listener trên không còn tới được nó. Mốc nằm ở store nên không mất.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (event.type === "removed" && isServerVersionKey(event.query.queryKey)) rerender();
      }),
    [client],
  );

  useQuery({
    queryKey: serverVersionQueryKey,
    queryFn: async ({ signal }) => {
      const version = await fetchServerVersion(signal);
      versionStore.record(version);
      return version;
    },
    retry: false,
  });

  const { baseline, latest } = useSyncExternalStore(versionStore.subscribe, versionStore.snapshot);
  const reload = useCallback((): void => window.location.reload(), []);
  return { available: newVersionAvailable(baseline, latest), reload };
}
