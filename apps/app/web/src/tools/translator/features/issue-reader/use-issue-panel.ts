import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { FOCUSABLE_SELECTOR, rowLinkOf, trapTarget } from "./panel-focus.ts";
import { closeStrategy, type IssuePanelList } from "./issue-panel-nav.ts";

/**
 * Đóng panel theo `closeStrategy` (112 D-4): mục lịch sử hiện tại do việc mở panel tạo ra và bộ lọc chưa đổi từ lúc mở thì lùi lịch sử
 * (Back/Esc/nút Đóng cùng một đường, danh sách nguyên trạng, không thêm mục); ngược lại (vào panel bằng cách khác, hoặc đã đổi lọc/tìm
 * trong lúc panel mở) bỏ `issue` khỏi search bằng `replace`, giữ bộ lọc hiện tại.
 */
export function useCloseIssuePanel(list: IssuePanelList): () => void {
  const router = useRouter();
  const closingRef = useRef(false);
  return () => {
    if (closingRef.current) return;
    closingRef.current = true;
    // Vị trí thật (route danh sách), không phải vị trí mặt nạ của `history.location`: history chỉ giữ state thật trong `__tempLocation`.
    const { state, search } = router.state.location;
    if (closeStrategy(state as unknown as Record<string, unknown>, search) === "back") {
      router.history.back();
      return;
    }
    void router.navigate({
      to: list,
      search: ((prev: Record<string, unknown>) => ({ ...prev, issue: undefined })) as never,
      replace: true,
    });
  };
}

const visible = (el: HTMLElement): boolean => el.getClientRects().length > 0;

/**
 * Hành vi hộp thoại modal của panel: phần sau (`#root`) `inert`, khoá cuộn nền (không đổi `scrollY`), focus vào gốc panel khi mở,
 * bẫy Tab, Esc đóng; khi gỡ thì trả focus về link dòng của issue đang hiển thị (không còn dòng → vùng nội dung của danh sách).
 */
export function useModalPanel(panelRef: { readonly current: HTMLElement | null }, issueId: string, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const issueRef = useRef(issueId);
  issueRef.current = issueId;

  useEffect(() => {
    const root = document.getElementById("root");
    root?.setAttribute("inert", "");
    const { body } = document;
    const prevOverflow = body.style.overflow;
    const prevPadding = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    panelRef.current?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        if (e.isComposing) return;
        e.preventDefault();
        if (!e.repeat) closeRef.current();
        return;
      }
      if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
      const panel = panelRef.current;
      if (panel === null) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(visible);
      const active = document.activeElement as HTMLElement | null;
      const stray = active !== null && active !== panel && panel.contains(active) && !items.includes(active);
      const target = trapTarget(items.length, active === null ? -1 : items.indexOf(active), e.shiftKey, stray);
      if (target === null) return;
      e.preventDefault();
      (target === "first" ? items[0] : items[items.length - 1])?.focus();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      root?.removeAttribute("inert");
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPadding;
      const link = rowLinkOf(document, issueRef.current);
      if (link !== null) {
        link.focus({ preventScroll: true });
        return;
      }
      const main = document.querySelector<HTMLElement>("main");
      if (main !== null) {
        const had = main.hasAttribute("tabindex");
        if (!had) {
          main.setAttribute("tabindex", "-1");
          main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
        }
        main.focus({ preventScroll: true });
      }
    };
  }, [panelRef]);
}
