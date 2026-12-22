import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { isOutOfViewport, oneLineOf, tooltipMaxWidth, tooltipPlacement, type Size, type TooltipPlacement } from "./tooltip-placement.ts";
import styles from "./TruncatedText.module.css";

interface TruncatedTextProps {
  /** Toàn văn (có thể nhiều dòng): tooltip hiện nguyên văn, giữ xuống dòng. */
  readonly text: string;
  /** `data-testid` của nút một dòng; tooltip mang `<testId>-tooltip`. */
  readonly testId?: string;
}

const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 100;

/** Mỗi lúc một tooltip: tooltip đang mở (của bất kỳ `TruncatedText` nào) đóng khi một tooltip khác mở. */
let closeActive: (() => void) | null = null;

const viewportSize = (): Size => ({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight });

/**
 * Chữ dài hiện gọn một dòng (cắt bằng "…"), toàn văn trong tooltip (113 mục UI). Trigger là `<button type="button">` một dòng (chữ một
 * dòng = `oneLineOf`, cũng là tên truy cập; không `aria-describedby` để trình đọc màn hình không đọc lặp). Tooltip `role="tooltip"` portal
 * vào `body`, `position: fixed` (không bị khung cuộn của bảng cắt), chỉ có trong DOM khi mở, vị trí do `tooltipPlacement`.
 *
 * Tương tác: rê chuột mở sau 150 ms, focus mở ngay; chuột rời cả trigger lẫn tooltip thì đóng sau 100 ms (rê sang tooltip vẫn mở,
 * WCAG 1.4.13); Enter/Space/bấm/chạm chỉ mở; Esc đóng, giữ focus (chỉ `preventDefault` khi đang mở); mất focus thì đóng (trừ khi chuột
 * đang ở trên trigger/tooltip); mỗi lúc một tooltip; cuộn/đổi cỡ tính lại vị trí, trigger ra khỏi khung nhìn thì đóng.
 */
export function TruncatedText({ text, testId }: TruncatedTextProps) {
  const tipId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const pointerInside = useRef(false);
  /** Kích thước tự nhiên đo được ở lần mở (hay đổi cỡ) gần nhất: cuộn chỉ cần tính lại vị trí. */
  const naturalSize = useRef<Size | null>(null);
  const [open, setOpen] = useState(false);
  /** `null` khi đang mở = đang đo (tooltip ẩn bằng `visibility`, chưa giới hạn chiều cao). */
  const [placement, setPlacement] = useState<TooltipPlacement | null>(null);

  const clearTimers = useCallback((): void => {
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
  }, []);

  const close = useCallback((): void => {
    clearTimers();
    setOpen(false);
  }, [clearTimers]);

  const show = useCallback((): void => {
    clearTimers();
    setOpen(true);
  }, [clearTimers]);

  // Mỗi lúc một tooltip.
  useEffect(() => {
    if (!open) return;
    if (closeActive !== null && closeActive !== close) closeActive();
    closeActive = close;
    return () => {
      if (closeActive === close) closeActive = null;
    };
  }, [open, close]);

  useEffect(() => clearTimers, [clearTimers]);

  // Đóng thì bỏ vị trí; đổi chữ khi đang mở thì đo lại.
  useLayoutEffect(() => {
    naturalSize.current = null;
    setPlacement(null);
  }, [open, text]);

  // Đo (khi `placement === null`) rồi đặt vị trí, trước khi trình duyệt vẽ.
  useLayoutEffect(() => {
    if (!open || placement !== null) return;
    const tip = tipRef.current;
    const button = buttonRef.current;
    if (tip === null || button === null) return;
    const r = tip.getBoundingClientRect();
    naturalSize.current = { width: r.width, height: r.height };
    setPlacement(tooltipPlacement(button.getBoundingClientRect(), naturalSize.current, viewportSize()));
  }, [open, placement]);

  // Cuộn (mọi khung cuộn) tính lại vị trí, trigger ra khỏi khung nhìn thì đóng; đổi cỡ thì đo lại (bề rộng tối đa đổi theo khung nhìn).
  useEffect(() => {
    if (!open) return;
    const onScroll = (e: Event): void => {
      const button = buttonRef.current;
      if (button === null || (e.target instanceof Node && tipRef.current?.contains(e.target))) return;
      const rect = button.getBoundingClientRect();
      const vp = viewportSize();
      if (isOutOfViewport(rect, vp)) {
        close();
        return;
      }
      if (naturalSize.current !== null) setPlacement(tooltipPlacement(rect, naturalSize.current, vp));
    };
    const onResize = (): void => {
      naturalSize.current = null;
      setPlacement(null);
    };
    // Esc đóng tooltip (kể cả khi mở bằng chuột, focus ở nơi khác); phím đã được xử lý ở nơi khác thì bỏ qua.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  const onPointerEnter = (): void => {
    pointerInside.current = true;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    if (!open && openTimer.current === null) openTimer.current = window.setTimeout(show, HOVER_OPEN_MS);
  };
  const onPointerLeave = (): void => {
    pointerInside.current = false;
    if (openTimer.current !== null) window.clearTimeout(openTimer.current);
    openTimer.current = null;
    if (open && closeTimer.current === null) closeTimer.current = window.setTimeout(close, HOVER_CLOSE_MS);
  };

  const oneLine = oneLineOf(text);
  const vp = open ? viewportSize() : null;
  const tipStyle: CSSProperties | undefined =
    vp === null
      ? undefined
      : placement === null
        ? { top: 0, left: 0, maxWidth: tooltipMaxWidth(vp.width), maxHeight: "none", visibility: "hidden" }
        : { top: placement.top, left: placement.left, maxWidth: tooltipMaxWidth(vp.width), maxHeight: placement.maxHeight };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        data-open={open ? "true" : undefined}
        data-testid={testId}
        onFocus={show}
        onBlur={() => {
          if (!pointerInside.current) close();
        }}
        onClick={show}
        onMouseEnter={onPointerEnter}
        onMouseLeave={onPointerLeave}
      >
        <span className={styles.line}>{oneLine}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={tipRef}
              id={tipId}
              role="tooltip"
              className={styles.tip}
              style={tipStyle}
              data-testid={testId === undefined ? undefined : `${testId}-tooltip`}
              onMouseEnter={onPointerEnter}
              onMouseLeave={onPointerLeave}
            >
              {text}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
