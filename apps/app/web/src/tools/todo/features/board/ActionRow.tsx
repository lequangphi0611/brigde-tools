import { useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { focusStayed } from "./focus.ts";
import { menuPlacement } from "./menu-placement.ts";
import { isCancelKey } from "./quick-add-keys.ts";
import styles from "./ActionRow.module.css";

interface ActionRowProps {
  readonly label: string;
  readonly testId: string;
  /** Nút ⋯ mở menu này: chỗ đặt tính từ đây, Escape trả focus về đây. */
  readonly anchor: RefObject<HTMLButtonElement>;
  readonly onClose: () => void;
  /** Dòng chứa ⋯ rời trang lúc menu đang mở (xoá, ẩn ở nơi khác). `held`: focus đang ở ⋯ hay trong menu của dòng. */
  readonly onVanished?: (held: boolean) => void;
  readonly children: ReactNode;
}

/** Phím cuộn trang hay vùng cuộn. */
const SCROLL_KEYS: ReadonlySet<string> = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
/** Kiểu của React 18 chưa có `popover`. */
const POPOVER = { popover: "manual" };
/** Dòng việc và mục trong dải là `li`, dải tên sticky là `header`. */
const rowOf = (trigger: HTMLElement): HTMLElement => trigger.closest<HTMLElement>("li, header") ?? trigger;

function place(menu: HTMLElement, trigger: HTMLElement): void {
  menu.style.maxHeight = "";
  const bar = trigger.closest("[data-sticky-id]")?.querySelector('[data-testid="todo-sticky-actions"]');
  const root = document.documentElement;
  const { left, top, maxHeight } = menuPlacement(
    { trigger: trigger.getBoundingClientRect(), row: rowOf(trigger).getBoundingClientRect(), barRight: bar?.getBoundingClientRect().right ?? null },
    { width: menu.offsetWidth, height: menu.offsetHeight },
    { width: root.clientWidth, height: root.clientHeight },
  );
  Object.assign(menu.style, { left: `${left}px`, top: `${top}px`, maxHeight: `${maxHeight}px` });
}

/**
 * Menu nổi của ⋯ (162). Popover API (`popover="manual"`) để lên lớp trên cùng mà vẫn là con của dòng: `contains`, thứ tự Tab và việc giữ
 * sticky không đổi. Chỗ đặt tính lúc mở và khi đổi cỡ cửa sổ, không bám theo dòng: "Lên", "Xuống" bấm liền không trượt sang mục khác.
 * Đóng khi bấm ra ngoài, focus rời, Escape hay người dùng cuộn (không nghe `scroll`: lệnh sắp xếp tự cuộn cho dòng còn thấy).
 */
export function ActionRow({ label, testId, anchor, onClose, onVanished, children }: ActionRowProps) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  /** Mục của menu nhận focus gần nhất. */
  const focused = useRef<Element | null>(null);
  const latest = useRef({ onClose, onVanished });
  latest.current = { onClose, onVanished };

  // Ở mọi lần vẽ: React dời thẻ trong DOM thì trình duyệt đóng popover.
  useLayoutEffect(() => {
    const menu = ref.current!;
    if (!menu.matches(":popover-open")) menu.showPopover();
    if (placed.current || anchor.current === null) return;
    placed.current = true;
    place(menu, anchor.current);
  });

  // Mục đang giữ focus bị gỡ lúc menu còn mở (bảng đổi ở nơi khác): về ⋯, không để focus rơi về đầu trang.
  useLayoutEffect(() => {
    if (focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    if (document.activeElement === document.body) anchor.current?.focus({ preventScroll: true });
  });

  useLayoutEffect(() => {
    const trigger = anchor.current;
    const row = trigger === null ? null : rowOf(trigger);
    return () => {
      // Lúc này dòng còn trong trang; sau lượt vẽ mới biết là chỉ đóng menu hay cả dòng bị gỡ.
      const held = row?.contains(document.activeElement) === true;
      queueMicrotask(() => {
        if (row !== null && !row.isConnected) latest.current.onVanished?.(held);
      });
    };
  }, [anchor]);

  useEffect(() => {
    const menu = ref.current!;
    const inMenu = (target: EventTarget | null): boolean => target instanceof Node && menu.contains(target);
    const close = (): void => latest.current.onClose();
    const onOutside = (event: Event): void => {
      if (!inMenu(event.target) && !(event.target instanceof Node && anchor.current?.contains(event.target))) close();
    };
    /** Đóng vì cuộn: focus đang ở trong menu thì về ⋯, không kéo trang theo. */
    const closeByScroll = (): void => {
      if (inMenu(document.activeElement)) anchor.current?.focus({ preventScroll: true });
      close();
    };
    const onScrollInput = (event: Event): void => {
      if (!inMenu(event.target)) closeByScroll();
    };
    const onKey = (event: KeyboardEvent): void => {
      const { key, keyCode, repeat, isComposing } = event;
      if (isCancelKey({ key, keyCode, repeat, isComposing })) {
        anchor.current?.focus();
        return close();
      }
      if (!SCROLL_KEYS.has(key) || event.ctrlKey || event.metaKey || event.altKey || !(event.target instanceof Element)) return;
      // Phím của ô nhập, ô chọn, và Space bấm nút thì không cuộn.
      if (event.target.closest(key === " " ? "select, input, textarea, button, a" : "select, input, textarea") !== null) return;
      // Màn thấp: menu tự cuộn thì phím là của menu.
      if (inMenu(event.target) && menu.scrollHeight > menu.clientHeight) return;
      closeByScroll();
    };
    let frame = 0;
    const onResize = (): void => {
      // Chờ bảng vẽ lại theo cỡ mới (lưới, bảng tự do) rồi mới đo.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (anchor.current !== null) place(menu, anchor.current);
      });
    };
    const passive = { capture: true, passive: true };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("focusin", onOutside, true);
    document.addEventListener("wheel", onScrollInput, passive);
    document.addEventListener("touchmove", onScrollInput, passive);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("focusin", onOutside, true);
      document.removeEventListener("wheel", onScrollInput, passive);
      document.removeEventListener("touchmove", onScrollInput, passive);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [anchor]);

  // Bấm vào đệm, đường kẻ của menu không được đẩy focus về đầu trang.
  const keepFocus = (event: MouseEvent): void => {
    if ((event.target as Element).closest("button, select") === null) event.preventDefault();
  };

  return (
    <div ref={ref} className={styles.menu} role="group" aria-label={label} data-testid={testId} onFocus={(event) => (focused.current = event.target)} onMouseDown={keepFocus} {...POPOVER}>
      {children}
    </div>
  );
}

/** Focus đang ở dòng vừa mất thì đưa tới `target`, trừ khi nơi khác đã đưa đi trước. */
export function refocusAfterVanish(held: boolean, target: HTMLElement | null): void {
  if (held && focusStayed(null)) target?.focus({ preventScroll: true });
}
