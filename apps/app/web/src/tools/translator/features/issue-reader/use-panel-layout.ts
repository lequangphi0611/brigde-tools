import { useEffect, useLayoutEffect, useState } from "react";
import { listInert, PANEL_SIDE_QUERY, panelLayoutMode, type PanelLayout } from "./panel-layout.ts";

/** Thuộc tính trên `<html>` khi panel mở (`side` | `cover`): CSS co danh sách theo nó (mục UI 112), không theo route. */
const HTML_ATTR = "data-issue-panel";

/** Vùng danh sách: `main` của trang đang nằm sau panel (một `main` duy nhất trong app). */
const listMain = (): HTMLElement | null => document.querySelector<HTMLElement>("main");

/** Bố cục đổi mà `scrollY` bị dời (scroll anchoring, cắt theo chiều cao mới) thì đặt lại (027 AC-9). Đọc `scrollY` ép bố cục ngay. */
const keepScroll = (y: number): void => {
  if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
};

/**
 * Bố cục hai chế độ của panel issue (112 D-2, mục UI): theo `matchMedia` (`PANEL_SIDE_QUERY`), đổi khi đổi cỡ cửa sổ, không đóng panel.
 * - `<html data-issue-panel="side|cover">` khi panel mở, bỏ khi đóng.
 * - `cover`: vùng danh sách (`main`) `inert`, khoá cuộn trang (danh sách bị che; không đổi `scrollY`). `side`: không `inert`, không khoá.
 * - Giữ `scrollY` qua mở/đóng/đổi chế độ: vùng danh sách `overflow-anchor: none` trong lúc panel mở (và thêm hai khung hình sau khi đóng),
 *   rồi đặt lại `scrollY` nếu bố cục mới dời nó.
 * Trả chế độ hiện tại và mép trên của panel ở cửa sổ hẹp (< 900px: ngay dưới thanh trên của shell, tức mép trên của `main`).
 */
export function usePanelLayout(): { readonly mode: PanelLayout; readonly coverTop: number } {
  const [mode, setMode] = useState<PanelLayout>(() => panelLayoutMode(window.innerWidth));
  const [coverTop, setCoverTop] = useState(0);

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
    const y = window.scrollY;
    const scrollbar = window.innerWidth - html.clientWidth;
    main?.style.setProperty("overflow-anchor", "none");
    html.setAttribute(HTML_ATTR, mode);
    if (listInert(mode)) main?.setAttribute("inert", "");
    else main?.removeAttribute("inert");
    if (mode === "cover") {
      body.style.overflow = "hidden";
      if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    } else {
      body.style.overflow = "";
      body.style.paddingRight = "";
    }
    keepScroll(y);
  }, [mode]);

  // Đóng panel: gỡ mọi thứ; giữ `scrollY` nếu danh sách vẫn là danh sách đó (đóng bằng Esc/Back), không đụng trang khác (bấm sidebar).
  useLayoutEffect(() => {
    return () => {
      const main = listMain();
      const y = window.scrollY;
      document.documentElement.removeAttribute(HTML_ATTR);
      main?.removeAttribute("inert");
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
      if (main === null) return;
      keepScroll(y);
      requestAnimationFrame(() => requestAnimationFrame(() => main.style.removeProperty("overflow-anchor")));
    };
  }, []);

  // Cửa sổ hẹp ở `cover`: panel bắt đầu ngay dưới thanh trên của shell (mép trên của `main`), đo lại khi đổi cỡ.
  useLayoutEffect(() => {
    if (mode !== "cover") return;
    const measure = (): void => setCoverTop(Math.max(0, Math.round(listMain()?.getBoundingClientRect().top ?? 0)));
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [mode]);

  return { mode, coverTop };
}
