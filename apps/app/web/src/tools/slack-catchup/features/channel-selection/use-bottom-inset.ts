import { useEffect, type RefObject } from "react";

/** Bề rộng mà khung lựa chọn là thanh dính đáy (trùng media query trong CSS của trang). */
const BAR_QUERY = "(max-width: 1039px)";
/** Lề dưới của trang: cuộn hết trang thì thanh cách đáy màn đúng chừng này. */
const PAGE_GAP = 16;

/**
 * Báo cho thẻ nổi của shell ("Có bản mới", góc dưới trái) chiều cao thanh đáy để thẻ nằm phía trên, không che nút của thanh
 * (biến `--page-inset-bottom` ở `html`).
 */
export function useBottomInset(ref: RefObject<HTMLElement>): void {
  useEffect(() => {
    const bar = ref.current;
    if (bar === null) return;
    const root = document.documentElement;
    const narrow = window.matchMedia(BAR_QUERY);
    const apply = (): void => {
      if (narrow.matches) root.style.setProperty("--page-inset-bottom", `${bar.offsetHeight + PAGE_GAP}px`);
      else root.style.removeProperty("--page-inset-bottom");
    };
    const observer = new ResizeObserver(apply);
    observer.observe(bar);
    narrow.addEventListener("change", apply);
    apply();
    return () => {
      observer.disconnect();
      narrow.removeEventListener("change", apply);
      root.style.removeProperty("--page-inset-bottom");
    };
  }, [ref]);
}
