import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { isGoingToAnotherPage, PAGE_LOADING_DELAY_MS, PAGE_LOADING_TEXT } from "./page-loading.ts";
import styles from "./PageLoading.module.css";

interface PageLoadingProps {
  readonly layout: "sidebar" | "plain";
}

/**
 * Dòng "Đang tải trang…" (199): trang cũ còn nguyên trong lúc chờ file của tool hay API mà trang đích hỏi trước khi mở. Vùng
 * `role="status"` luôn có trong DOM để trình đọc màn hình được báo khi chữ xuất hiện.
 */
export function PageLoading({ layout }: PageLoadingProps) {
  const going = useRouterState({ select: (s) => isGoingToAnotherPage(s.status, s.location.pathname, s.resolvedLocation?.pathname) });
  const [waitedLong, setWaitedLong] = useState(false);
  useEffect(() => {
    if (!going) return;
    const timer = setTimeout(() => setWaitedLong(true), PAGE_LOADING_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setWaitedLong(false);
    };
  }, [going]);
  const show = going && waitedLong;
  return (
    <div className={`${styles.line} t-ui`} role="status" data-layout={layout} data-testid={show ? "page-loading" : undefined}>
      {show ? PAGE_LOADING_TEXT : null}
    </div>
  );
}
