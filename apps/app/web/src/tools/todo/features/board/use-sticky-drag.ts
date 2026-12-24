import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";
import type { Spot, StickySpot } from "./api.ts";
import { measureSpots } from "./free-board-dom.ts";
import { boardRight, clampSpot, passedThreshold, STICKY_WIDTH } from "./free-board.ts";

/** Lần kéo đang diễn ra (đã qua ngưỡng), để vẽ. */
export interface Drag {
  readonly stickyId: number;
  readonly at: Spot;
  /** Kéo bắt đầu từ lưới: chỗ đo được của mọi sticky lúc đó; `null` = đang ở bảng tự do. */
  readonly frozen: ReadonlyMap<number, Spot> | null;
  /** Cỡ tối thiểu của bảng trong lúc kéo: kéo ngược về không làm vùng cuộn co lại dưới con trỏ. */
  readonly keep: { readonly width: number; readonly height: number };
}

export interface StickyDragOptions {
  readonly boardRef: RefObject<HTMLDivElement>;
  /** `false` ở màn hẹp. */
  readonly enabled: boolean;
  /** Id các sticky đang hiện: sticky đang kéo rời bảng thì huỷ. */
  readonly visible: readonly number[];
  /** Chỗ đang vẽ ở bảng tự do; `null` = đang là lưới. */
  readonly drawn: ReadonlyMap<number, Spot> | null;
  /** Thả ở bảng tự do, chỗ khác lúc đầu. */
  readonly onMove: (stickyId: number, spot: Spot) => void;
  /** Thả lần kéo bắt đầu từ lưới: chỗ của cả bảng. */
  readonly onArrange: (spots: readonly StickySpot[], stickyId: number) => void;
}

/** Một lần nhấn ở dải tên, chưa hay đã thành kéo. */
interface Press {
  readonly stickyId: number;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  /** Con trỏ so với góc trên trái của thẻ. */
  readonly dx: number;
  readonly dy: number;
  x: number;
  y: number;
  drag: Drag | null;
  maxX: number;
  origin: Spot;
  readonly dispose: () => void;
}

/** Phần tử tương tác trong dải tên: nhấn ở đó không phải nắm. */
const CONTROLS = "button, input, select, textarea, a";

/**
 * Kéo sticky bằng Pointer Events (159, ADR-0064), chỉ nắm ở dải tên, chỉ nút chính. Con trỏ được giữ bởi chính bảng (không phải thẻ), để thẻ bị
 * gỡ giữa chừng không làm mất sự kiện. Escape, `pointercancel`, mất capture: huỷ, không gửi gì.
 */
export function useStickyDrag(options: StickyDragOptions) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<Press | null>(null);
  const latest = useRef(options);
  latest.current = options;

  /** Kết thúc lần nhấn: gỡ listener, nhả con trỏ. */
  const end = (): void => {
    const current = press.current;
    if (current === null) return;
    press.current = null;
    current.dispose();
    const board = latest.current.boardRef.current;
    if (board?.hasPointerCapture(current.pointerId)) board.releasePointerCapture(current.pointerId);
    setDrag(null);
  };

  /** Bắt đầu kéo thật; `false` = thẻ không còn. */
  const begin = (current: Press): boolean => {
    const { boardRef, drawn, enabled } = latest.current;
    const board = boardRef.current;
    const scroll = board?.parentElement;
    if (!enabled || !board || !scroll) return false;
    const frozen = drawn === null ? new Map(measureSpots(board).map(({ stickyId, x, y }) => [stickyId, { x, y }])) : null;
    const spots = drawn ?? frozen!;
    const origin = spots.get(current.stickyId);
    if (origin === undefined) return false;
    const padding = getComputedStyle(scroll);
    const visibleWidth = scroll.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
    current.maxX = boardRight(visibleWidth, spots.values()) - STICKY_WIDTH;
    current.origin = origin;
    current.drag = { stickyId: current.stickyId, at: origin, frozen, keep: { width: current.maxX + STICKY_WIDTH, height: board.offsetHeight } };
    return true;
  };

  /** Đặt sticky theo con trỏ; gọi cả khi trang hay vùng bảng cuộn mà con trỏ đứng yên. */
  const follow = (): void => {
    const current = press.current;
    const board = latest.current.boardRef.current;
    if (!current?.drag || !board) return;
    const rect = board.getBoundingClientRect();
    const at = clampSpot({ x: current.x - rect.left - current.dx, y: current.y - rect.top - current.dy }, current.maxX);
    const { keep } = current.drag;
    current.drag = { ...current.drag, at, keep: { ...keep, height: Math.max(keep.height, board.offsetHeight) } };
    setDrag(current.drag);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>): void => {
    if (press.current !== null || !latest.current.enabled || event.button !== 0 || !event.isPrimary) return;
    const target = event.target as Element;
    const card = target.closest<HTMLElement>('[data-testid="todo-sticky"]');
    if (card === null || target.closest("header") === null || target.closest(CONTROLS) !== null) return;
    const box = card.getBoundingClientRect();
    const onKey = (key: globalThis.KeyboardEvent): void => {
      if (key.key !== "Escape") return;
      if (press.current?.drag) {
        key.preventDefault();
        key.stopPropagation();
      }
      end();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", follow, true);
    press.current = {
      stickyId: Number(card.dataset.stickyId),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: event.clientX - box.left,
      dy: event.clientY - box.top,
      x: event.clientX,
      y: event.clientY,
      drag: null,
      maxX: 0,
      origin: { x: 0, y: 0 },
      dispose: () => {
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("scroll", follow, true);
      },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>): void => {
    const current = press.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    current.x = event.clientX;
    current.y = event.clientY;
    if (current.drag === null) {
      if (!passedThreshold(current.x - current.startX, current.y - current.startY)) return;
      if (!begin(current)) return end();
    }
    follow();
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>): void => {
    const current = press.current;
    if (current === null || current.pointerId !== event.pointerId) return;
    // Trang có thể vừa cuộn mà sự kiện cuộn chưa tới: đặt theo đúng chỗ con trỏ lúc thả.
    current.x = event.clientX;
    current.y = event.clientY;
    follow();
    const { drag: done, origin, stickyId } = current;
    end();
    if (done === null) return;
    const { at, frozen } = done;
    const { onMove, onArrange } = latest.current;
    if (frozen !== null) onArrange([...frozen].map(([id, spot]) => ({ stickyId: id, ...(id === stickyId ? at : spot) })), stickyId);
    else if (at.x !== origin.x || at.y !== origin.y) onMove(stickyId, at);
  };

  const cancel = (event: PointerEvent<HTMLElement>): void => {
    if (press.current?.pointerId === event.pointerId) end();
  };

  const gone = drag !== null && (!options.enabled || !options.visible.includes(drag.stickyId));
  useLayoutEffect(() => {
    if (gone) end();
  }, [gone]);
  useEffect(() => end, []);

  return {
    drag,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: cancel,
      // Cảm ứng tự giữ con trỏ ở phần tử con rồi chuyển sang bảng: chỉ tính khi chính bảng mất.
      onLostPointerCapture: (event: PointerEvent<HTMLElement>): void => {
        if (event.target === event.currentTarget) cancel(event);
      },
      // Đang nắm dải tên thì không mất focus của ô đang gõ và không bôi đen chữ.
      onMouseDown: (event: MouseEvent<HTMLElement>): void => {
        if (press.current !== null) event.preventDefault();
      },
    },
  };
}
