import { useLayoutEffect, useRef, useState } from "react";

/** Vùng cuộn ngang có đang thật sự cuộn được không (191 B5): chỉ khi đó nó mới là điểm dừng bàn phím. */
export function useScrollable() {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const check = () => setScrollable(el.scrollWidth > el.clientWidth);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, ...(scrollable ? { tabIndex: 0 } : {}) };
}
