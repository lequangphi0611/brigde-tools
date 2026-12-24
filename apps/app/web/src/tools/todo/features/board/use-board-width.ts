import { useCallback, useRef, useState } from "react";
import { visibleWidth } from "./free-board-dom.ts";

/** Bề ngang bảng đang thấy, cho mép phải của nút dời; 0 khi vùng cuộn chưa có. Gắn `ref` vào vùng cuộn. */
export function useBoardWidth(): { readonly ref: (scroll: HTMLDivElement | null) => void; readonly width: number } {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((scroll: HTMLDivElement | null): void => {
    observer.current?.disconnect();
    observer.current = null;
    if (scroll === null) return;
    observer.current = new ResizeObserver(() => setWidth(visibleWidth(scroll)));
    observer.current.observe(scroll);
  }, []);
  return { ref, width };
}
