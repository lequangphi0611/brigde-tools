import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { arrangeStore } from "./board-stores.ts";
import { NO_STRIP, sameStrip, stripState, type StripState } from "./bottom-strip.ts";

const ROW = '[data-testid="todo-task"]';

/** Cuộn **trong vùng cuộn của sticky** (không cuộn trang) cho `target` hiện ra. */
function reveal(scroller: HTMLElement, target: Element): void {
  const box = scroller.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  if (rect.bottom > box.bottom) scroller.scrollTop += rect.bottom - box.bottom;
  else if (rect.top < box.top) scroller.scrollTop -= box.top - rect.top;
}

function measure(scroller: HTMLElement, content: HTMLElement): StripState {
  const box = scroller.getBoundingClientRect();
  const heading = scroller.querySelector("[data-done-heading]")?.getBoundingClientRect() ?? null;
  const section = scroller.parentElement!;
  const sectionBox = section.getBoundingClientRect();
  // Mép dưới bên trong của sticky, tính như sticky chưa cuộn (`overflow: hidden` vẫn cuộn được khi phần tử bị cắt nhận focus).
  const innerBottom = sectionBox.bottom - (section.offsetHeight - section.clientTop - section.clientHeight) - section.scrollTop;
  // Hàng ở chân sticky con (158) nằm sau dải, không phải chỗ của vùng cuộn. Cao bao nhiêu tuỳ chữ trong hàng, không tuỳ dải.
  const footerHeight = section.querySelector<HTMLElement>(":scope > [data-sticky-footer]")?.offsetHeight ?? 0;
  const open = scroller.querySelectorAll(`${ROW}:not([data-state="done"])`);
  return stripState({
    viewTop: box.top,
    viewBottom: box.bottom,
    contentHeight: scroller.scrollHeight,
    roomHeight: innerBottom - box.top - footerHeight,
    contentBottom: content.getBoundingClientRect().bottom,
    heading,
    lastOpenBottom: open[open.length - 1]?.getBoundingClientRect().bottom ?? null,
  });
}

const STICKY_MOVE = '[data-testid="todo-sticky-up"], [data-testid="todo-sticky-down"]';

/**
 * Đổi thứ tự sticky có thể đưa thẻ ra ngoài khung nhìn: nút "Lên trước", "Xuống sau" đang giữ focus phải còn thấy. Chỉ khi chính tab này vừa
 * bấm (lệnh đang gửi): thứ tự đổi từ tab khác thì không kéo trang khỏi chỗ đang đọc.
 */
function keepMoveButtonInView(sticky: HTMLElement): void {
  if (arrangeStore.get().pending?.kind !== "sticky") return;
  const active = document.activeElement;
  if (active && sticky.contains(active) && active.matches(STICKY_MOVE)) active.scrollIntoView({ block: "nearest" });
}

/** Dòng cuối cùng hiện trọn trong vùng cuộn nhận focus, khi nút vừa bấm sắp biến mất. */
function focusVisibleRow(scroller: HTMLElement): void {
  const box = scroller.getBoundingClientRect();
  const visible = Array.from(scroller.querySelectorAll<HTMLElement>(ROW)).filter((row) => {
    const rect = row.getBoundingClientRect();
    return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
  });
  visible.at(-1)?.querySelector<HTMLElement>("input:not(:disabled), button")?.focus({ preventScroll: true });
}

/** Khoá dòng đầu và dòng cuối cần cho thấy (một dòng thì hai khoá bằng nhau). Không đủ chỗ cho cả đoạn thì dòng đầu được ưu tiên. */
export interface RevealRows {
  readonly first: string;
  readonly last: string;
}

export interface StickyScroll {
  readonly scrollerRef: RefObject<HTMLDivElement>;
  /** Bọc toàn bộ nội dung cuộn, để đo và để biết khi nó đổi cỡ. */
  readonly contentRef: RefObject<HTMLDivElement>;
  readonly strip: StripState;
  readonly onScroll: () => void;
  readonly jumpToDone: () => void;
  readonly scrollBelow: (button: HTMLElement) => void;
}

/**
 * Vùng cuộn của một sticky: trạng thái dải đáy, hai nút của dải, và cuộn tới các dòng `revealRows`. Vùng cuộn phải là con trực tiếp của sticky,
 * sau nó chỉ có dải đáy và hàng ở chân (`data-sticky-footer`, 158). Chỗ còn lại tính tới mép dưới của sticky, trừ chiều cao hàng ở chân; thêm
 * thứ gì dưới vùng cuộn mà không trừ ở đây thì dải bật tắt vô hạn.
 */
export function useStickyScroll(revealRows: { current: RevealRows | null }, order: string): StickyScroll {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [strip, setStrip] = useState<StripState>(NO_STRIP);
  const wasOverflow = useRef(false);
  /** React dời thẻ trong DOM thì vùng cuộn về 0 mà không phát sự kiện cuộn: nhớ chỗ đang đọc để trả lại. */
  const scrollTop = useRef(0);
  const lastOrder = useRef(order);

  const refresh = useCallback((): void => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const next = measure(scroller, content);
    setStrip((current) => (sameStrip(current, next) ? current : next));
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    // Trả chỗ cuộn trước khi đo dải. Thẻ bên cạnh cũng có thể là thẻ bị dời, nên mọi sticky đều làm.
    if (lastOrder.current !== order) {
      lastOrder.current = order;
      scroller.scrollTop = scrollTop.current;
      keepMoveButtonInView(scroller.parentElement!);
    }
    const next = measure(scroller, content);
    if (!sameStrip(next, strip)) setStrip(next);
    // Dải sắp hiện hay mất làm vùng cuộn đổi cỡ: chờ lần vẽ sau rồi mới cuộn tới dòng cần thấy.
    if (next.overflow !== strip.overflow) return;
    const appeared = strip.overflow && !wasOverflow.current;
    wasOverflow.current = strip.overflow;
    const rowOf = (key: string | undefined): Element | null => (key === undefined ? null : scroller.querySelector(`[data-key="${key}"]`));
    const first = rowOf(revealRows.current?.first);
    const last = rowOf(revealRows.current?.last);
    if (first && last) {
      revealRows.current = null;
      reveal(scroller, last);
      reveal(scroller, first);
      refresh();
      return;
    }
    // Dải vừa hiện có thể che hàng nút hay ô sửa đang mở ở đáy.
    const opened = appeared ? scroller.querySelector('[role="group"], [data-editing="true"]') : null;
    if (opened) reveal(scroller, opened);
  });

  // Đổi cỡ khung nhìn, đổi chiều cao trong một dòng (không làm sticky vẽ lại).
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(refresh);
    if (scrollerRef.current) observer.observe(scrollerRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [refresh]);

  const jumpToDone = (): void => {
    const scroller = scrollerRef.current;
    const heading = scroller?.querySelector("[data-done-heading]");
    if (!scroller || !heading) return;
    scroller.scrollTop += heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const target = heading.querySelector<HTMLElement>("button") ?? scroller.querySelector<HTMLElement>(`${ROW}[data-state="done"] input:not(:disabled)`);
    target?.focus({ preventScroll: true });
    refresh();
  };

  const scrollBelow = (button: HTMLElement): void => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const hadFocus = document.activeElement === button || document.activeElement === document.body;
    // Chừa lại một dòng để không mất chỗ đang đọc.
    scroller.scrollTop += Math.max(scroller.clientHeight - 32, 32);
    if (hadFocus && !measure(scroller, content).more) focusVisibleRow(scroller);
    refresh();
  };

  const onScroll = (): void => {
    scrollTop.current = scrollerRef.current?.scrollTop ?? 0;
    refresh();
  };

  return { scrollerRef, contentRef, strip, onScroll, jumpToDone, scrollBelow };
}
