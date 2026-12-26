import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { listInert, PANEL_SIDE_QUERY, panelLayoutMode, type PanelLayout } from "./panel-layout.ts";

/** Thuộc tính trên `<html>` khi panel mở (`side` | `cover`): CSS co danh sách theo nó (mục UI 112), không theo route. */
const HTML_ATTR = "data-issue-panel";

/** Vùng danh sách: `main` của trang đang nằm sau panel (một `main` duy nhất trong app). */
const listMain = (): HTMLElement | null => document.querySelector<HTMLElement>("main");

/** Thanh trên của shell (sidebar) ở cửa sổ hẹp; cùng ngưỡng 900px với `Sidebar.module.css`. */
const shellBar = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-testid="app-sidebar"]');
const NARROW_QUERY = "(max-width: 899px)";

/** Bố cục đổi mà `scrollY` bị dời (scroll anchoring, cắt theo chiều cao mới) thì đặt lại (027 AC-9). Đọc `scrollY` ép bố cục ngay. */
const keepScroll = (y: number): void => {
  if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
};

/** Dòng của issue đang mở trong danh sách (`data-panel-current`, đặt cùng lần render với panel). */
const currentRow = (): HTMLElement | null => listMain()?.querySelector<HTMLElement>('[data-panel-current="true"]') ?? null;
const inViewport = (el: HTMLElement): boolean => {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
};

/** Chạy một thay đổi bố cục mà `row` đứng yên trên màn hình (cột co lại thì các dòng cao lên, giữ `scrollY` là dòng trôi đi); không có dòng nào đang thấy thì giữ `scrollY`. */
const keepRowInPlace = (row: HTMLElement | null, change: () => void): void => {
  const y = window.scrollY;
  const top = row !== null && inViewport(row) ? row.getBoundingClientRect().top : null;
  change();
  if (top === null || row === null || !row.isConnected) keepScroll(y);
  else window.scrollBy(0, row.getBoundingClientRect().top - top);
};

/**
 * Bố cục hai chế độ của panel issue (112 D-2, mục UI): theo `matchMedia` (`PANEL_SIDE_QUERY`), đổi khi đổi cỡ cửa sổ, không đóng panel.
 * - `<html data-issue-panel="side|cover">` khi panel mở, bỏ khi đóng.
 * - `cover`: vùng danh sách (`main`) `inert`, khoá cuộn trang (danh sách bị che; không đổi `scrollY`). `side`: không `inert`, không khoá.
 * - Dòng đang mở đứng yên trên màn hình qua mở/đóng/đổi chế độ (`keepRowInPlace`); đổi issue (j/k) thì cuộn vừa đủ để thấy dòng mới. Vùng danh sách `overflow-anchor: none` trong lúc panel mở (và thêm hai khung hình sau khi đóng),
 *   rồi đặt lại vị trí nếu bố cục mới dời nó.
 * Trả chế độ hiện tại và mép trên của panel ở `cover` (`coverTop`): mép trên của `main` (dưới banner của tool, 092, nếu có), và ở cửa sổ
 * hẹp (< 900px) không cao hơn mép dưới của thanh trên của shell (thanh này `sticky` khi panel mở, nên trang đã cuộn thì panel nằm ngay dưới nó).
 */
export function usePanelLayout(issueId: string): { readonly mode: PanelLayout; readonly coverTop: number } {
  const [mode, setMode] = useState<PanelLayout>(() => panelLayoutMode(window.innerWidth));
  const [coverTop, setCoverTop] = useState(0);
  // Lúc đóng, dòng đã mất dấu `data-panel-current`: nhớ phần tử.
  const rowRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const query = window.matchMedia(PANEL_SIDE_QUERY);
    const update = (): void => setMode(panelLayoutMode(window.innerWidth));
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);

  // Áp chế độ: thuộc tính `<html>`, `inert` của vùng danh sách, khoá cuộn ở `cover`. Không gỡ ở đây (đổi chế độ không qua trạng thái "đóng").
  useLayoutEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const main = listMain();
    rowRef.current = currentRow();
    const scrollbar = window.innerWidth - html.clientWidth;
    main?.style.setProperty("overflow-anchor", "none");
    keepRowInPlace(rowRef.current, () => {
      html.setAttribute(HTML_ATTR, mode);
      if (mode === "cover") {
        body.style.overflow = "hidden";
        if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
      } else {
        body.style.overflow = "";
        body.style.paddingRight = "";
      }
    });
    if (listInert(mode)) main?.setAttribute("inert", "");
    else main?.removeAttribute("inert");
  }, [mode]);

  // Đổi issue khi panel đang mở (j/k, link trong panel): danh sách cuộn theo, vừa đủ để thấy dòng.
  useLayoutEffect(() => {
    const row = currentRow();
    if (row !== null && rowRef.current !== null && row !== rowRef.current) row.scrollIntoView({ block: "nearest" });
    if (row !== null) rowRef.current = row;
  }, [issueId]);

  // Đóng panel: gỡ mọi thứ; giữ chỗ dòng đang mở nếu danh sách vẫn là danh sách đó (đóng bằng Esc/Back), không đụng trang khác (bấm sidebar).
  useLayoutEffect(() => {
    return () => {
      const main = listMain();
      keepRowInPlace(rowRef.current, () => {
        document.documentElement.removeAttribute(HTML_ATTR);
        main?.removeAttribute("inert");
        document.body.style.overflow = "";
        document.body.style.paddingRight = "";
      });
      if (main === null) return;
      requestAnimationFrame(() => requestAnimationFrame(() => main.style.removeProperty("overflow-anchor")));
    };
  }, []);

  // `cover`: panel bắt đầu ở mép trên của `main` (dưới banner của tool, dưới thanh trên của shell ở cửa sổ hẹp); trang đã cuộn thì không
  // lên quá mép dưới của thanh trên (cửa sổ hẹp, thanh `sticky`) hay mép trên khung nhìn. Đo lại khi đổi cỡ, khi cuộn (theo chương trình,
  // vd. focus vào banner), khi bố cục thân trang đổi (banner hiện/ẩn).
  useLayoutEffect(() => {
    if (mode !== "cover") return;
    const narrow = window.matchMedia(NARROW_QUERY);
    const measure = (): void => {
      const mainTop = listMain()?.getBoundingClientRect().top ?? 0;
      const barBottom = narrow.matches ? (shellBar()?.getBoundingClientRect().bottom ?? 0) : 0;
      setCoverTop(Math.round(Math.max(0, mainTop, barBottom)));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [mode]);

  return { mode, coverTop };
}
