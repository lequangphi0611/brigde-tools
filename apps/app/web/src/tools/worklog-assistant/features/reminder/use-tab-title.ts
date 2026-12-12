import { useEffect, useRef } from "react";
import { TITLE_BLINK_MS, tabTitleOf } from "./reminder-logic.ts";

/**
 * Tiêu đề tab theo số ngày thiếu (092 D-8): tab hiện "(N) <gốc>" tĩnh; tab ẩn luân phiên "(N) Thiếu log" ↔ "(N) <gốc>" mỗi 1,5 giây;
 * N = 0 hoặc chưa biết → tiêu đề gốc. Tiêu đề gốc đọc lúc mount; trả lại khi unmount (đăng xuất, mất quyền tool, trang không sidebar).
 */
export function useTabTitle(count: number): void {
  const original = useRef<string | null>(null);
  useEffect(() => {
    // Đọc trong hiệu ứng (sau khi hiệu ứng dọn của lần mount trước đã trả tiêu đề gốc), một lần cho mỗi lần mount.
    if (original.current === null) original.current = document.title;
    const base = original.current;
    let alternate = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const apply = (): void => {
      const title = tabTitleOf(base, count, alternate);
      if (document.title !== title) document.title = title;
    };
    const sync = (): void => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      alternate = false;
      apply();
      if (count >= 1 && document.visibilityState === "hidden") {
        timer = setInterval(() => {
          alternate = !alternate;
          apply();
        }, TITLE_BLINK_MS);
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      if (timer !== undefined) clearInterval(timer);
      document.title = base;
    };
  }, [count]);
}
