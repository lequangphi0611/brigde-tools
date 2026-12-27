import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { focusPanelOnIssueChange, rowLinkOf } from "./panel-focus.ts";
import { panelEscapeAction } from "./panel-keys.ts";
import { closeStrategy, type IssuePanelList } from "./issue-panel-nav.ts";

/** Chờ quá lâu mà chưa thấy history báo đã lùi xong (vd. lịch sử ngắn hơn dự kiến) thì vẫn làm bước tiếp theo, để nút Đóng không kẹt. */
const GO_SETTLE_FALLBACK_MS = 1000;

/**
 * Đóng panel theo `closeStrategy` (112 D-4; 054b D-3): Esc / nút Đóng luôn đóng hẳn về danh sách ở mọi độ sâu.
 * - `back`: lùi `steps` mục lịch sử trong **một** lần (`history.back()` khi 1, `history.go(-n)` khi nhiều: một `popstate`, không đi qua
 *   từng issue trung gian), danh sách nguyên trạng, không thêm mục. Mỗi mục giữ vị trí thật của nó trong `__tempLocation` (ADR-0025 QĐ 3)
 *   nên đích là đúng mục danh sách trước khi mở panel.
 * - `replace`: (bộ lọc/ô tìm đã đổi trong lúc panel mở, hoặc panel mở bằng URL không cờ) lùi `backFirst` mục về mục mở panel (nếu > 0),
 *   chờ history báo xong, rồi bỏ `issue` bằng `replace` với search danh sách **lúc bấm đóng** (giữ bộ lọc hiện tại).
 */
export function useCloseIssuePanel(list: IssuePanelList): () => void {
  const router = useRouter();
  const closingRef = useRef(false);
  return () => {
    if (closingRef.current) return;
    closingRef.current = true;
    // Vị trí thật (route danh sách), không phải vị trí mặt nạ của `history.location`: history chỉ giữ state thật trong `__tempLocation`.
    const { state, search } = router.state.location;
    const strategy = closeStrategy(state as unknown as Record<string, unknown>, search);
    if (strategy.kind === "back") {
      // Lùi không thành (lịch sử ngắn hơn dự kiến) thì panel vẫn mở: mở khoá để Esc / Đóng dùng lại được.
      setTimeout(() => {
        closingRef.current = false;
      }, GO_SETTLE_FALLBACK_MS);
      if (strategy.steps === 1) router.history.back();
      else router.history.go(-strategy.steps);
      return;
    }
    const { issue: _drop, ...listSearch } = search as Record<string, unknown>;
    const replaceWithList = (): void => {
      // Mở khoá sau khi thay: nếu `popstate` tới muộn hơn bản dự phòng và đưa panel trở lại, Esc / Đóng vẫn dùng được.
      closingRef.current = false;
      void router.navigate({ to: list, search: listSearch as never, replace: true, resetScroll: false });
    };
    if (strategy.backFirst === 0) {
      replaceWithList();
      return;
    }
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(fallback);
      replaceWithList();
    };
    // History (popstate) báo sau khi đã về mục mở panel; `replace` lúc đó thay đúng mục ấy.
    const unsubscribe = router.history.subscribe(finish);
    const fallback = setTimeout(finish, GO_SETTLE_FALLBACK_MS);
    router.history.go(-strategy.backFirst);
  };
}

/** Trả focus khi panel đóng tại chỗ: link dòng của issue đang hiển thị; không còn dòng thì vùng nội dung của danh sách (`main`). */
function returnFocus(issueId: string, main: HTMLElement): void {
  const link = rowLinkOf(document, issueId);
  if (link !== null) {
    link.focus({ preventScroll: true });
    return;
  }
  if (!main.hasAttribute("tabindex")) {
    main.setAttribute("tabindex", "-1");
    main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
  }
  main.focus({ preventScroll: true });
}

/**
 * Focus và Esc của panel không modal (112 D-5): không `inert`, không bẫy Tab, không khoá cuộn ở đây.
 * Mở: focus vào gốc panel. Đổi issue: vào gốc panel khi vừa mở từ chính dòng của issue đó hoặc focus đã rơi (`focusPanelOnIssueChange`);
 * j/k khi focus ở dòng khác thì giữ focus. Esc (listener ở `document`, theo `panelEscapeAction`): đóng, trừ khi đang gõ ở ô nhập hoặc
 * một thành phần khác đã xử lý (chuông đang mở chặn lan truyền). Gỡ khi đóng tại chỗ: trả focus về link dòng của issue đang hiển thị;
 * gỡ vì rời trang danh sách thì không đụng focus.
 */
export function usePanelFocus(panelRef: { readonly current: HTMLElement | null }, issueId: string, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const issueRef = useRef(issueId);
  issueRef.current = issueId;

  useEffect(() => {
    // `main` của danh sách lúc mở: còn trong DOM khi gỡ panel = đóng tại chỗ (Esc, nút Đóng, Back); đã bị gỡ = rời trang
    // (sidebar, mục chuông, "Mở trang đầy đủ"), khi đó không trả focus để khỏi giật focus của trang mới.
    const listMain = document.querySelector<HTMLElement>("main");
    panelRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent): void => {
      const action = panelEscapeAction({
        key: e.key,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        repeat: e.repeat,
        isComposing: e.isComposing,
        defaultPrevented: e.defaultPrevented,
        target: e.target as HTMLElement | null,
      });
      if (action !== "close") return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (listMain?.isConnected === true) returnFocus(issueRef.current, listMain);
    };
  }, [panelRef]);

  const shownRef = useRef(issueId);
  useEffect(() => {
    if (shownRef.current === issueId) return;
    shownRef.current = issueId;
    const panel = panelRef.current;
    if (panel === null) return;
    const active = document.activeElement;
    const inPanel = active !== null && panel.contains(active);
    const lost = active === null || active === document.body;
    const row = !inPanel && active instanceof HTMLElement ? active.closest<HTMLElement>("[data-issue-id]") : null;
    if (focusPanelOnIssueChange({ inPanel, lost, rowIssueId: row?.dataset["issueId"] ?? null }, issueId)) panel.focus({ preventScroll: true });
  }, [issueId, panelRef]);
}
